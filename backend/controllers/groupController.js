const crypto = require("crypto");
const User = require("../models/User");
const Group = require("../models/Group");
const GroupJoinRequest = require("../models/GroupJoinRequest");
const Notification = require("../models/Notification");
const Payment = require("../models/Payment");
const Event = require("../models/Event");
const SwapMonthsRequest = require("../models/SwapMonthsRequest");
const formatResponse = require("../utils/responseFormatter");
const { isValidId, startOfToday, escapeRegex } = require("../utils/validation");
const { buildGroupInsights, withDeadline } = require("../services/publicData/groupInsights");
const { isCountryCode } = require("../services/publicData/holidays");
const { isGoalCategory, getGoalPriceTrend } = require("../services/publicData/goals");
const { monthlyEquivalent, normalizeInterests, daysBeforePayday } = require("../utils/budget");

const isMember = (group, userId) =>
  group.users.some((u) => (u._id || u).toString() === userId) ||
  (group.admin._id || group.admin).toString() === userId;

// Once payouts have started, membership and the payout order are locked:
// otherwise someone could collect the pot and then leave, or a late joiner
// could shift everyone's payout dates.
const STARTED_MESSAGE = "This group has already started payouts";

// Create Group
const createGroup = async (req, res) => {
  const {
    name,
    description,
    startDate,
    monthlyExpense,
    dueDate,
    members = [],
    requiredMembers,
    payoutIntervalDays,
    goalCategory = "other",
    goalAmount,
    interests = [],
  } = req.body;
  const userId = req.user.userId;

  const tags = normalizeInterests(interests);
  const goalPrice = goalAmount === undefined || goalAmount === "" || goalAmount === null ? undefined : Number(goalAmount);
  if (!isGoalCategory(goalCategory)) {
    return res.status(400).json(formatResponse("Unknown savings goal."));
  }
  if (goalPrice !== undefined && (!Number.isFinite(goalPrice) || goalPrice < 1 || goalPrice > 1000000)) {
    return res.status(400).json(formatResponse("Goal amount must be between $1 and $1,000,000."));
  }
  if (tags === null) {
    return res.status(400).json(formatResponse("Interests must be a list of tags."));
  }

  const amount = Number(monthlyExpense);
  const memberCount = Number(requiredMembers);
  const interval = Number(payoutIntervalDays);
  const start = new Date(startDate);
  if (typeof name !== "string" || !name.trim() || name.length > 80) {
    return res.status(400).json(formatResponse("Group name is required (max 80 characters)."));
  }
  if (!Number.isFinite(amount) || amount < 1 || amount > 10000) {
    return res.status(400).json(formatResponse("Contribution must be between $1 and $10,000."));
  }
  if (!Number.isInteger(memberCount) || memberCount < 2 || memberCount > 50) {
    return res.status(400).json(formatResponse("A group needs between 2 and 50 members."));
  }
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) {
    return res.status(400).json(formatResponse("Payout interval must be between 1 and 365 days."));
  }
  if (isNaN(start.getTime()) || start < startOfToday()) {
    return res.status(400).json(formatResponse("Start date must be today or later."));
  }
  if (!Array.isArray(members) || !members.every(isValidId)) {
    return res.status(400).json(formatResponse("Invalid member list."));
  }

  try {
    // Check if a group with the same name already exists
    const existingGroup = await Group.findOne({ name: name.trim() });
    if (existingGroup) {
      return res
        .status(400)
        .json(
          formatResponse(
            "A group with this name already exists. Please choose a different name."
          )
        );
    }

    // Remove duplicates and ensure the requesting user is in the group
    const uniqueMembers = [...new Set([userId, ...members])];

    // Ensure that the number of users doesn't exceed the requiredMembers limit
    if (uniqueMembers.length > memberCount) {
      return res
        .status(400)
        .json(
          formatResponse(
            "You cannot have more members than the required number."
          )
        );
    }

    // Create the new group - only add the creator initially
    const group = new Group({
      name: name.trim(),
      description,
      users: [userId], // Only add the creator initially
      admin: userId,
      startDate: start,
      monthlyExpense: amount,
      dueDate: Number(dueDate) || 1,
      requiredMembers: memberCount,
      payoutIntervalDays: interval,
      goalCategory,
      goalAmount: goalPrice,
      interests: tags,
    });
    await group.save();

    // Add creator to their own groups list
    const creator = await User.findById(userId);
    creator.groups.push(group._id);
    await creator.save();

    // Send invitations to other members instead of adding them directly
    const invitations = [];
    for (const memberId of uniqueMembers) {
      if (memberId.toString() !== userId.toString()) {
        // Check if there's already a pending request
        const existingRequest = await GroupJoinRequest.findOne({
          sender: memberId,
          group: group._id,
          status: "pending",
        });

        if (!existingRequest) {
          const groupJoinRequest = new GroupJoinRequest({
            sender: memberId,
            group: group._id,
            invitedBy: userId,
            requestType: "admin_invitation",
          });
          const invitedUser = await User.findById(memberId);
          if (invitedUser) {
            await groupJoinRequest.save();
            const notification = new Notification({
              user: memberId,
              type: "Request",
              title: "Group Invitation",
              message: `${creator.username} has invited you to join the group ${group.name}.`,
              groupJoinRequest: groupJoinRequest._id,
            });
            await notification.save();

            invitations.push({
              userId: memberId,
              requestId: groupJoinRequest._id,
            });

            // Emit socket event if available
            if (req.io) {
              req.io.to(memberId.toString()).emit("groupJoinRequest", {
                notification,
                message: notification.message,
              });
            }
          }
        }
      }
    }

    // Return a success response
    res.status(201).json(
      formatResponse("Group created successfully", {
        groupId: group._id,
        memberCount: 1, // Only creator is added
        members: [userId],
        requiredMembers: group.requiredMembers,
        endDate: group.endDate,
        invitations: invitations,
      })
    );
  } catch (err) {
    console.error("Error creating group:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

const joinGroup = async (req, res) => {
  const userId = req.user.userId;
  const { groupId } = req.body;

  if (!isValidId(groupId)) {
    return res.status(400).json(formatResponse("A valid groupId is required"));
  }

  try {
    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }

    if (group.payoutStarted) {
      return res.status(400).json(formatResponse(STARTED_MESSAGE));
    }

    if (group.users.includes(userId)) {
      return res
        .status(400)
        .json(formatResponse("You are already a member of this group"));
    }

    if (group.users.length >= group.requiredMembers) {
      return res.status(400).json(formatResponse("This group is already full"));
    }

    const existingRequest = await GroupJoinRequest.findOne({
      sender: userId,
      group: groupId,
      status: "pending",
    });
    if (existingRequest) {
      return res.status(400).json(formatResponse("Join request already sent"));
    }

    const groupJoinRequest = new GroupJoinRequest({
      sender: userId,
      group: groupId,
      requestType: "user_request",
    });
    await groupJoinRequest.save();

    const adminId = group.admin.toString();
    const admin = await User.findById(adminId);

    if (!admin) {
      return res.status(500).json(formatResponse("Admin user not found"));
    }

    admin.groupJoinRequests.push(groupJoinRequest._id);
    await admin.save();

    // So the admin also sees it on the group page
    group.joinRequests.push(groupJoinRequest._id);
    await group.save();

    const user = await User.findById(userId);

    const notification = new Notification({
      user: adminId,
      type: "Request",
      title: "Group Join Request",
      message: `${user.username} has requested to join your group ${group.name}.`,
      groupJoinRequest: groupJoinRequest._id,
    });
    await notification.save();

    if (req.io) {
      req.io.to(adminId).emit("groupJoinRequest", {
        notification,
        message: notification.message,
      });
    }

    res.status(200).json(
      formatResponse("Group join request sent successfully", {
        groupId: group._id,
        requestId: groupJoinRequest._id,
        adminId: admin._id,
      })
    );
  } catch (err) {
    console.error("Error during join group process:", err.message);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

// Invite user to group (admin only)
const inviteUserToGroup = async (req, res) => {
  const userId = req.user.userId; // Admin's userId
  const { groupId, invitedUserId } = req.body;

  if (!isValidId(groupId) || !isValidId(invitedUserId)) {
    return res.status(400).json(formatResponse("Valid groupId and invitedUserId are required"));
  }

  try {
    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }

    // Check if user is admin
    if (group.admin.toString() !== userId) {
      return res
        .status(403)
        .json(formatResponse("Only the group admin can invite users"));
    }

    if (group.payoutStarted) {
      return res.status(400).json(formatResponse(STARTED_MESSAGE));
    }

    const invitedUser = await User.findById(invitedUserId);
    if (!invitedUser) {
      return res.status(404).json(formatResponse("Invited user not found"));
    }

    // Check if user is already a member
    if (group.users.includes(invitedUserId)) {
      return res
        .status(400)
        .json(formatResponse("User is already a member of this group"));
    }

    // Check if group is full
    if (group.users.length >= group.requiredMembers) {
      return res.status(400).json(formatResponse("This group is already full"));
    }

    // Check if there's already a pending request/invitation
    const existingRequest = await GroupJoinRequest.findOne({
      sender: invitedUserId,
      group: groupId,
      status: "pending",
    });
    if (existingRequest) {
      return res
        .status(400)
        .json(
          formatResponse(
            "A pending request or invitation already exists for this user"
          )
        );
    }

    // Create invitation
    const groupJoinRequest = new GroupJoinRequest({
      sender: invitedUserId,
      group: groupId,
      invitedBy: userId,
      requestType: "admin_invitation",
    });
    await groupJoinRequest.save();

    const admin = await User.findById(userId);

    // Create notification for the invited user
    const notification = new Notification({
      user: invitedUserId,
      type: "Request",
      title: "Group Invitation",
      message: `${admin.username} has invited you to join the group ${group.name}.`,
      groupJoinRequest: groupJoinRequest._id,
    });
    await notification.save();

    if (req.io) {
      req.io.to(invitedUserId.toString()).emit("groupJoinRequest", {
        notification,
        message: notification.message,
      });
    }

    res.status(200).json(
      formatResponse("User invited successfully", {
        groupId: group._id,
        requestId: groupJoinRequest._id,
        invitedUserId: invitedUserId,
      })
    );
  } catch (err) {
    console.error("Error inviting user to group:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

const respondToGroupJoinRequest = async (req, res) => {
  const userId = req.user.userId;
  const { requestId, response } = req.body;

  if (!isValidId(requestId)) {
    return res.status(400).json(formatResponse("A valid requestId is required"));
  }

  try {
    const groupJoinRequest = await GroupJoinRequest.findById(
      requestId
    ).populate("group");
    if (!groupJoinRequest) {
      return res
        .status(404)
        .json(formatResponse("Group join request not found"));
    }

    const group = groupJoinRequest.group;
    if (!group) {
      await GroupJoinRequest.findByIdAndDelete(requestId);
      return res.status(404).json(formatResponse("Group no longer exists"));
    }

    // Determine who can respond based on request type
    if (groupJoinRequest.requestType === "user_request") {
      // User requested to join - only admin can respond
      if (group.admin.toString() !== userId) {
        return res.status(403).json(formatResponse("Unauthorized action"));
      }
    } else if (groupJoinRequest.requestType === "admin_invitation") {
      // Admin invited user - only the invited user can respond
      if (groupJoinRequest.sender.toString() !== userId) {
        return res
          .status(403)
          .json(
            formatResponse("Only the invited user can respond to this invitation")
          );
      }
    }

    let responseMessage = "";
    if (response === "accepted") {
      const sender = await User.findById(groupJoinRequest.sender);
      if (!sender) {
        await GroupJoinRequest.findByIdAndDelete(requestId);
        return res.status(404).json(formatResponse("User no longer exists"));
      }

      if (group.payoutStarted) {
        return res.status(400).json(formatResponse(STARTED_MESSAGE));
      }

      // Check if group is still not full
      if (group.users.length >= group.requiredMembers) {
        return res
          .status(400)
          .json(formatResponse("This group is already full"));
      }

      // Check if user is already a member
      if (group.users.includes(sender._id)) {
        await GroupJoinRequest.findByIdAndDelete(requestId);
        return res
          .status(400)
          .json(formatResponse("User is already a member of this group"));
      }

      group.users.push(sender._id);
      sender.groups.push(group._id);

      await group.save();
      await sender.save();

      // Update request status
      groupJoinRequest.status = "accepted";
      await groupJoinRequest.save();

      responseMessage =
        groupJoinRequest.requestType === "admin_invitation"
          ? "Group invitation accepted"
          : "Group join request accepted";
    } else {
      // Denied
      groupJoinRequest.status = "denied";
      await groupJoinRequest.save();
      responseMessage =
        groupJoinRequest.requestType === "admin_invitation"
          ? "Group invitation denied"
          : "Group join request denied";
    }

    // Delete the request after handling
    await GroupJoinRequest.findByIdAndDelete(requestId);
    await Group.updateOne({ _id: group._id }, { $pull: { joinRequests: groupJoinRequest._id } });

    res.status(200).json(
      formatResponse(responseMessage, {
        adminId: group.admin,
        userId: groupJoinRequest.sender,
        requestId: requestId,
        groupId: group._id,
      })
    );
  } catch (err) {
    console.error("Error responding to group join request:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

// Discover: open circles the user isn't in, best interest match first.
// Optional filters: ?category=car_used&maxMonthly=400&q=nurses
const getAvailableGroups = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { category, q } = req.query;
    const maxMonthly = req.query.maxMonthly !== undefined ? Number(req.query.maxMonthly) : null;

    const filter = {
      startDate: { $gt: new Date() },
      payoutStarted: { $ne: true },
      users: { $nin: [userId] },
    };
    if (category && isGoalCategory(category)) filter.goalCategory = category;
    if (typeof q === "string" && q.trim()) {
      const tag = q.trim().toLowerCase();
      filter.$or = [{ interests: tag }, { name: { $regex: escapeRegex(q.trim()), $options: "i" } }];
    }

    const [availableGroups, me, joinRequests] = await Promise.all([
      Group.find(filter).populate("users", "username profilePicture").limit(200),
      User.findById(userId).select("interests").lean(),
      GroupJoinRequest.find({ sender: userId }).select("group"),
    ]);
    const myInterests = new Set(me?.interests || []);
    const requestedGroupIds = new Set(joinRequests.map((r) => r.group.toString()));

    const groups = availableGroups
      .map((group) => {
        const interval = group.payoutIntervalDays || 30;
        const matchedInterests = (group.interests || []).filter((t) => myInterests.has(t));
        return {
          _id: group._id,
          name: group.name,
          description: group.description,
          startDate: group.startDate,
          endDate: group.endDate,
          monthlyExpense: group.monthlyExpense,
          monthlyEquivalent: monthlyEquivalent(group.monthlyExpense, interval),
          requiredMembers: group.requiredMembers,
          payoutIntervalDays: interval,
          goalCategory: group.goalCategory || "other",
          interests: group.interests || [],
          matchedInterests,
          users: group.users.map((user) => ({
            _id: user._id,
            username: user.username,
            profilePicture: user.profilePicture,
          })),
          admin: group.admin,
          isFull: group.users.length >= group.requiredMembers,
          hasSentJoinRequest: requestedGroupIds.has(group._id.toString()),
        };
      })
      .filter((g) => maxMonthly === null || !Number.isFinite(maxMonthly) || g.monthlyEquivalent <= maxMonthly)
      .sort((a, b) =>
        a.isFull - b.isFull ||
        b.matchedInterests.length - a.matchedInterests.length ||
        new Date(a.startDate) - new Date(b.startDate)
      );

    res.status(200).json(formatResponse("Available groups retrieved successfully", groups));
  } catch (err) {
    console.error("Error fetching available groups:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const getGroupDetails = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.user.userId;

  try {
    const group = await Group.findById(groupId)
      .populate({
        path: "admin",
        select: "username email profilePicture",
      })
      .populate({
        path: "users",
        select: "username email profilePicture",
      })
      .populate({
        path: "joinRequests",
        populate: {
          path: "sender",
          select: "username email profilePicture",
        },
      })
      .populate({
        path: "payoutSchedule.user",
        select: "username email profilePicture",
      });

    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }

    // PRIVACY: non-members (e.g. someone browsing Discover) only see the
    // public summary — no member emails, payments or payout order.
    if (!isMember(group, userId)) {
      return res.status(200).json(
        formatResponse("Group details retrieved successfully", {
          id: group._id,
          name: group.name,
          description: group.description,
          admin: { id: group.admin._id, username: group.admin.username },
          startDate: group.startDate,
          endDate: group.endDate,
          monthlyExpense: group.monthlyExpense,
          requiredMembers: group.requiredMembers,
          payoutIntervalDays: group.payoutIntervalDays || 30,
          payoutStarted: group.payoutStarted,
          memberCount: group.users.length,
          goalCategory: group.goalCategory || "other",
          interests: group.interests || [],
          monthlyEquivalent: monthlyEquivalent(group.monthlyExpense, group.payoutIntervalDays || 30),
          users: [],
          joinRequests: [],
          payoutSchedule: [],
          payments: [],
          isMember: false,
          hasSentJoinRequest: group.joinRequests.some(
            (r) => r.sender && r.sender._id.toString() === userId
          ),
        })
      );
    }
    const viewerIsAdmin = group.admin._id.toString() === userId;

    // Each user appears once, in payout order
    const seenUserIds = new Set();
    const baseSchedule = group.payoutSchedule
      .filter((schedule) => schedule.user)
      .map((schedule) => ({
        userId: schedule.user._id.toString(),
        username: schedule.user.username,
        email: schedule.user.email,
        payoutDate: schedule.payoutDate || null,
        baseDate: schedule.baseDate || schedule.payoutDate || null,
      }))
      .filter((schedule) => {
        if (seenUserIds.has(schedule.userId)) return false;
        seenUserIds.add(schedule.userId);
        return true;
      })
      .sort((a, b) => new Date(a.payoutDate) - new Date(b.payoutDate));

    // Public-data extras (holidays, FX, inflation). Never blocks the page.
    const viewer = await User.findById(userId).select("homeCurrency payday").lean();
    const [insights, goalTrend] = await Promise.all([
      buildGroupInsights(group, baseSchedule, viewer?.homeCurrency).catch(() => ({
        schedule: baseSchedule, payoutAmount: null, holidayDataAvailable: false, homeCurrencyEstimate: null, inflation: null,
      })),
      withDeadline(getGoalPriceTrend(group.goalCategory || "other")),
    ]);

    // Check if the current user has already sent a join group request
    const hasSentJoinRequest = group.joinRequests.some((request) => {
      return request.sender && request.sender._id.toString() === userId;
    });

    // Fetch all payments for the group
    // Note: The unique index on Payment model prevents new duplicates
    // But we still deduplicate here in case old duplicates exist
    const allPayments = await Payment.find({ group: groupId })
      .populate({
        path: "user",
        select: "username email profilePicture",
      })
      .select("month amount paid paymentIntentId")
      .sort({ month: -1 }); // Sort by month descending

    // Deduplicate payments: keep only one payment per user per day
    const seenPayments = new Map();
    const payments = [];
    
    for (const payment of allPayments) {
      if (!payment.user) continue;
      
      const userId = payment.user._id.toString();
      const monthDate = payment.month instanceof Date 
        ? payment.month 
        : new Date(payment.month);
      
      // Normalize to start of day for comparison
      const dayKey = new Date(
        monthDate.getFullYear(),
        monthDate.getMonth(),
        monthDate.getDate()
      ).getTime();
      
      const key = `${userId}-${dayKey}`;
      
      // Only add if we haven't seen this user-day combination
      if (!seenPayments.has(key)) {
        seenPayments.set(key, true);
        payments.push(payment);
      }
    }

    res.status(200).json(
      formatResponse("Group details retrieved successfully", {
        id: group._id,
        name: group.name,
        description: group.description,
        admin: {
          id: group.admin._id,
          username: group.admin.username,
          email: group.admin.email,
          profilePicture: group.admin.profilePicture,
        },
        startDate: group.startDate,
        endDate: group.endDate,
        monthlyExpense: group.monthlyExpense,
        dueDate: group.dueDate,
        requiredMembers: group.requiredMembers,
        users: group.users.map((user) => ({
          id: user._id,
          username: user.username,
          email: user.email,
          profilePicture: user.profilePicture,
        })),
        joinRequests: (viewerIsAdmin ? group.joinRequests : [])
          .filter((request) => request.sender)
          .map((request) => ({
          id: request._id,
          sender: {
            id: request.sender._id,
            username: request.sender.username,
            email: request.sender.email,
            profilePicture: request.sender.profilePicture,
          },
          status: request.status,
          createdAt: request.createdAt,
        })),
        // Flag contributions due 1–3 days before the viewer's next payday
        // (their own payout row is skipped: they receive, not pay, that day)
        payoutSchedule: insights.schedule.map((row) => {
          const d = row.userId === userId ? null : daysBeforePayday(row.payoutDate, viewer?.payday);
          return { ...row, daysBeforePayday: d >= 1 && d <= 3 ? d : null };
        }),
        payoutAmount: insights.payoutAmount,
        country: group.country || "US",
        shiftPayoutsOffHolidays: !!group.shiftPayoutsOffHolidays,
        goalCategory: group.goalCategory || "other",
        goalAmount: group.goalAmount ?? null,
        goalTrend,
        interests: group.interests || [],
        monthlyEquivalent: monthlyEquivalent(group.monthlyExpense, group.payoutIntervalDays || 30),
        holidayDataAvailable: insights.holidayDataAvailable,
        homeCurrencyEstimate: insights.homeCurrencyEstimate,
        inflation: insights.inflation,
        payoutIntervalDays: group.payoutIntervalDays || 30,
        payoutStarted: group.payoutStarted,
        finalPayout: group.finalPayout,
        isMember: true,
        payments: (() => {
          const seenPayments = new Set();
          return payments
            .map((payment) => ({
              id: payment._id,
              user: payment.user
                ? {
                    id: payment.user._id.toString(),
                    username: payment.user.username,
                    email: payment.user.email,
                    profilePicture: payment.user.profilePicture,
                  }
                : null,
              month: payment.month,
              amount: payment.amount,
              paid: payment.paid,
              paymentIntentId: payment.paymentIntentId,
            }))
            .filter((payment) => {
              if (!payment.user?.id) return false;
              // Create a unique key from user ID and month
              const monthKey = payment.month 
                ? (payment.month instanceof Date 
                    ? payment.month.getTime() 
                    : new Date(payment.month).getTime())
                : null;
              const key = `${payment.user.id}-${monthKey}`;
              if (seenPayments.has(key)) {
                return false;
              }
              seenPayments.add(key);
              return true;
            });
        })(),
        hasSentJoinRequest,
      })
    );
  } catch (err) {
    console.error("Failed to retrieve group details:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};


const startGroupPayouts = async (req, res) => {
  const { groupId } = req.body;
  const userId = req.user.userId;

  if (!isValidId(groupId)) {
    return res.status(400).json(formatResponse("A valid groupId is required"));
  }

  try {
    const group = await Group.findById(groupId).populate("users");

    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }

    if (group.admin.toString() !== userId) {
      return res
        .status(403)
        .json(formatResponse("Only the group admin can start the payouts."));
    }

    if (group.users.length < group.requiredMembers) {
      return res
        .status(400)
        .json(
          formatResponse("The group is not full yet. Cannot start payouts.")
        );
    }

    if (group.payoutStarted) {
      return res.status(400).json(formatResponse("Payouts have already started."));
    }

    // If the planned start date has passed, start the rotation today so no
    // member's payout date is already in the past (the Group pre-save hook
    // rebuilds the schedule when startDate changes).
    const today = startOfToday();
    if (group.startDate < today) {
      group.startDate = today;
    }
    group.payoutStarted = true;
    // Final holiday recompute with the freshest data before dates lock
    if (group.shiftPayoutsOffHolidays) group.markModified("shiftPayoutsOffHolidays");

    // Assign payout dates to unassigned users based on interval
    const unassignedUsers = group.users.filter(
      (user) =>
        !group.payoutSchedule.some(
          (schedule) => schedule.user.toString() === user._id.toString()
        )
    );

    // Get existing payout dates
    const assignedDates = group.payoutSchedule
      .map((schedule) => schedule.payoutDate?.getTime())
      .filter(Boolean);

    // Assign payout dates starting from startDate with the interval
    unassignedUsers.forEach((user, index) => {
      // Find the next available date based on interval
      let payoutDate = new Date(group.startDate);
      let attempts = 0;
      const maxAttempts = group.requiredMembers * 2; // Safety limit

      // Find a date that's not already taken
      while (assignedDates.includes(payoutDate.getTime()) && attempts < maxAttempts) {
        payoutDate = new Date(group.startDate);
        payoutDate.setDate(
          payoutDate.getDate() + 
          (group.payoutSchedule.length + index) * group.payoutIntervalDays
        );
        attempts++;
      }

      group.payoutSchedule.push({
        user: user._id,
        payoutDate: payoutDate,
      });

      assignedDates.push(payoutDate.getTime());
    });

    await group.save();

    res.status(200).json(
      formatResponse("Group payouts started successfully", {
        groupId: group._id,
        payoutSchedule: group.payoutSchedule,
      })
    );
  } catch (err) {
    console.error("Error starting group payouts:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

const getGroupReceivers = async (req, res) => {
  const { groupId } = req.params;

  if (!isValidId(groupId)) {
    return res.status(400).json(formatResponse("A valid groupId is required"));
  }

  try {
    const group = await Group.findById(groupId).populate({
      path: "payoutSchedule.user",
      select: "username email",
    });

    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }

    if (!isMember(group, req.user.userId)) {
      return res.status(403).json(formatResponse("You are not a member of this group"));
    }

    // Remove duplicates by userId (each user should appear only once)
    const seenReceivers = new Set();
    const receivers = group.payoutSchedule
      .filter((schedule) => schedule.user)
      .map((schedule) => ({
        userId: schedule.user._id.toString(),
        username: schedule.user.username,
        email: schedule.user.email,
        payoutDate: schedule.payoutDate,
      }))
      .filter((receiver) => {
        if (seenReceivers.has(receiver.userId)) {
          return false;
        }
        seenReceivers.add(receiver.userId);
        return true;
      });

    res.status(200).json(
      formatResponse("Group receivers retrieved successfully", {
        groupId: group._id,
        receivers,
      })
    );
  } catch (err) {
    console.error("Error retrieving group receivers:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

const swapUserMonths = async (req, res) => {
  const { groupId, oldUserId, newUserId } = req.body;
  const userId = req.user.userId; // Assuming req.user contains the authenticated user's info

  try {
    // Find the group and check if it exists
    const group = await Group.findById(groupId).populate({
      path: "payoutSchedule.user",
      select: "username email",
    });

    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }

    // Check if the current user is the admin of the group
    if (group.admin.toString() !== userId.toString()) {
      return res
        .status(403)
        .json(
          formatResponse("Only the group admin can send a swap months request.")
        );
    }

    // Find old and new user schedules
    const oldUserSchedule = group.payoutSchedule.find(
      (schedule) => schedule.user && schedule.user._id.toString() === oldUserId
    );

    const newUserSchedule = group.payoutSchedule.find(
      (schedule) => schedule.user && schedule.user._id.toString() === newUserId
    );

    if (!oldUserSchedule || !newUserSchedule) {
      return res
        .status(400)
        .json(formatResponse("One or both users do not have assigned months."));
    }

    // A payout that already happened can't be swapped — that would let
    // someone receive the pot twice.
    const today = startOfToday();
    if (oldUserSchedule.payoutDate < today || newUserSchedule.payoutDate < today) {
      return res.status(400).json(formatResponse("Only upcoming payout dates can be swapped."));
    }
    if (oldUserId === newUserId) {
      return res.status(400).json(formatResponse("Pick two different members."));
    }

    // Create a swap months request
    const swapRequest = new SwapMonthsRequest({
      group: groupId,
      oldUser: oldUserId,
      newUser: newUserId,
    });
    await swapRequest.save();

    // Notify the old user about the request
    const oldUserNotification = new Notification({
      user: oldUserId,
      type: "Request", // Marked as a request
      title: "Swap Month Request",
      message: `You have a month swap request with user ${newUserSchedule.user.username}. Please accept or deny.`,
      swapMonthsRequest: swapRequest._id, // Reference to the swap request
    });
    await oldUserNotification.save();

    // Notify the new user about the request
    const newUserNotification = new Notification({
      user: newUserId,
      type: "Request", // Marked as a request
      title: "Swap Month Request",
      message: `You have a month swap request with user ${oldUserSchedule.user.username}. Please accept or deny.`,
      swapMonthsRequest: swapRequest._id, // Reference to the swap request
    });
    await newUserNotification.save();

    res
      .status(200)
      .json(
        formatResponse(
          "Swap months request created successfully. Users have been notified."
        )
      );
  } catch (err) {
    console.error("Error creating swap months request:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

const handleSwapRequest = async (req, res) => {
  const { notificationId, response } = req.body;
  const userId = req.user.userId;
  if (response === "accepted") {
    try {
      const notification = await Notification.findById(notificationId).populate(
        "swapMonthsRequest"
      );

      if (!notification) {
        return res.status(404).json(formatResponse("Notification not found"));
      }

      const swapRequest = notification.swapMonthsRequest;
      if (!swapRequest) {
        return res
          .status(400)
          .json(
            formatResponse("No swap request associated with this notification")
          );
      }

      if (swapRequest.isResolved) {
        return res.status(400).json(formatResponse("This swap request has already been resolved"));
      }

      if (
        swapRequest.oldUser.toString() !== userId.toString() &&
        swapRequest.newUser.toString() !== userId.toString()
      ) {
        return res
          .status(403)
          .json(
            formatResponse("You are not authorized to accept this swap request")
          );
      }

      if (swapRequest.oldUser.toString() === userId.toString()) {
        swapRequest.oldUserApproval = true;
      } else if (swapRequest.newUser.toString() === userId.toString()) {
        swapRequest.newUserApproval = true;
      }

      await swapRequest.save();

      if (swapRequest.oldUserApproval && swapRequest.newUserApproval) {
        const group = await Group.findById(swapRequest.group).populate({
          path: "payoutSchedule.user",
        });

        const oldUserSchedule = group.payoutSchedule.find(
          (schedule) =>
            schedule.user &&
            schedule.user._id.toString() === swapRequest.oldUser.toString()
        );

        const newUserSchedule = group.payoutSchedule.find(
          (schedule) =>
            schedule.user &&
            schedule.user._id.toString() === swapRequest.newUser.toString()
        );

        const today = startOfToday();
        if (
          !oldUserSchedule ||
          !newUserSchedule ||
          oldUserSchedule.payoutDate < today ||
          newUserSchedule.payoutDate < today
        ) {
          swapRequest.isResolved = true;
          await swapRequest.save();
          return res.status(400).json(formatResponse("This swap is no longer possible — a payout date has passed."));
        }

        const tempPayoutDate = oldUserSchedule.payoutDate;
        const tempBaseDate = oldUserSchedule.baseDate;

        oldUserSchedule.payoutDate = newUserSchedule.payoutDate;
        newUserSchedule.payoutDate = tempPayoutDate;
        oldUserSchedule.baseDate = newUserSchedule.baseDate;
        newUserSchedule.baseDate = tempBaseDate;

        await group.save();
        swapRequest.isResolved = true;
        await swapRequest.save();

        return res
          .status(200)
          .json(formatResponse("Months successfully swapped"));
      }

      res
        .status(200)
        .json(
          formatResponse(
            "Swap request accepted, waiting for the other user to approve."
          )
        );
    } catch (err) {
      console.error("Error accepting swap request:", err);
      res
        .status(500)
        .json(formatResponse("Internal Server Error"));
    }
  } else {
    try {
      const notification = await Notification.findById(notificationId).populate(
        "swapMonthsRequest"
      );

      if (!notification) {
        return res.status(404).json(formatResponse("Notification not found"));
      }

      const swapRequest = notification.swapMonthsRequest;
      if (!swapRequest) {
        return res
          .status(400)
          .json(
            formatResponse("No swap request associated with this notification")
          );
      }

      if (swapRequest.isResolved) {
        return res.status(400).json(formatResponse("This swap request has already been resolved"));
      }

      if (
        swapRequest.oldUser.toString() !== userId.toString() &&
        swapRequest.newUser.toString() !== userId.toString()
      ) {
        return res
          .status(403)
          .json(
            formatResponse("You are not authorized to deny this swap request")
          );
      }

      swapRequest.isResolved = true;
      await swapRequest.save();

      res
        .status(200)
        .json(formatResponse("Swap request denied. No months were swapped"));
    } catch (err) {
      console.error("Error denying swap request:", err);
      res
        .status(500)
        .json(formatResponse("Internal Server Error"));
    }
  }
};

// Admin: bank-holiday country and the "shift payouts off holidays" setting.
// Only before payouts start — after that the dates are locked.
const updatePayoutSettings = async (req, res) => {
  const userId = req.user.userId;
  const { groupId, country, shiftPayoutsOffHolidays } = req.body;

  if (!isValidId(groupId)) {
    return res.status(400).json(formatResponse("A valid groupId is required"));
  }
  if (country !== undefined && !isCountryCode(country)) {
    return res.status(400).json(formatResponse("Country must be a 2-letter code like US or GH"));
  }
  if (shiftPayoutsOffHolidays !== undefined && typeof shiftPayoutsOffHolidays !== "boolean") {
    return res.status(400).json(formatResponse("shiftPayoutsOffHolidays must be true or false"));
  }

  try {
    const group = await Group.findById(groupId);
    if (!group) return res.status(404).json(formatResponse("Group not found"));
    if (group.admin.toString() !== userId) {
      return res.status(403).json(formatResponse("Only the group admin can change payout settings"));
    }
    if (group.payoutStarted) {
      return res.status(400).json(formatResponse("Payout dates are locked once payouts have started"));
    }

    if (country !== undefined) group.country = country;
    if (shiftPayoutsOffHolidays !== undefined) group.shiftPayoutsOffHolidays = shiftPayoutsOffHolidays;
    await group.save();

    res.status(200).json(
      formatResponse("Payout settings updated", {
        country: group.country,
        shiftPayoutsOffHolidays: group.shiftPayoutsOffHolidays,
        payoutSchedule: group.payoutSchedule.map((p) => ({
          userId: p.user, payoutDate: p.payoutDate, baseDate: p.baseDate,
        })),
      })
    );
  } catch (err) {
    console.error("Error updating payout settings:", err);
    res.status(500).json(formatResponse("Internal Server Error"));
  }
};

const getUserGroups = async (req, res) => {
  const userId = req.user.userId;

  try {
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json(formatResponse("User not found"));
    }

    // Find all groups where the user is a member
    const groups = await Group.find({
      _id: { $in: user.groups },
    })
      .populate("users", "username profilePicture")
      .populate("admin", "username email profilePicture");

    // Format groups to match the structure expected by frontend
    const userGroups = groups.map((group) => ({
      _id: group._id,
      name: group.name,
      description: group.description,
      startDate: group.startDate,
      endDate: group.endDate,
      monthlyExpense: group.monthlyExpense,
      requiredMembers: group.requiredMembers,
      payoutIntervalDays: group.payoutIntervalDays || 30,
      users: group.users.map((user) => ({
        _id: user._id,
        username: user.username,
        profilePicture: user.profilePicture,
      })),
      admin: group.admin
        ? {
            _id: group.admin._id,
            username: group.admin.username,
            email: group.admin.email,
            profilePicture: group.admin.profilePicture,
          }
        : null,
      isFull: group.users.length >= group.requiredMembers,
      goalCategory: group.goalCategory || "other",
      monthlyEquivalent: monthlyEquivalent(group.monthlyExpense, group.payoutIntervalDays || 30),
      hasSentJoinRequest: false, // User is already a member
    }));

    res.status(200).json(
      formatResponse("User groups retrieved successfully", userGroups)
    );
  } catch (err) {
    console.error("Error retrieving user groups:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

const updateGroupDescription = async (req, res) => {
  const { groupId, newDescription } = req.body;
  if (!isValidId(groupId) || typeof newDescription !== "string" || newDescription.length > 500) {
    return res.status(400).json(formatResponse("A valid groupId and description (max 500 characters) are required"));
  }
  try {
    // Find the group by ID
    const group = await Group.findById(groupId);

    if (!group) {
      return res.status(404).json({ message: "Group not found" });
    }

    if (group.admin.toString() !== req.user.userId) {
      return res.status(403).json(formatResponse("Only the group admin can edit the description"));
    }

    // Update the group description
    group.description = newDescription;

    // Save the group with the updated description
    await group.save();

    res.status(200).json(formatResponse("Group description updated successfully", {
      groupId: group._id,
      description: group.description,
    }));
  } catch (error) {
    console.error("Error updating group description:", error);
    res.status(500).json({
      message: "Failed to update group description",
    });
  }
};

// Leave group
const leaveGroup = async (req, res) => {
  const { groupId } = req.body;
  const userId = req.user.userId;

  try {
    // Find the group by ID
    const group = await Group.findById(groupId);

    const user = await User.findById(userId);

    if (!group) {
      return res.status(404).json({ message: "Group not found" });
    }

    // Check if the user is a member of the group
    if (!group.users.includes(userId)) {
      return res
        .status(400)
        .json({ message: "You are not a member of this group" });
    }

    if (group.payoutStarted) {
      return res.status(400).json(formatResponse("You can't leave a group after payouts have started"));
    }

    if (group.admin.toString() === userId) {
      return res.status(400).json(formatResponse("The admin can't leave — delete the group instead"));
    }

    // remove user from group
    group.users = group.users.filter((user) => user.toString() !== userId);

    // remove group from user
    user.groups = user.groups.filter((group) => group.toString() !== groupId);

    // Save the group and user
    await group.save();
    await user.save();

    res.status(200).json(formatResponse("You left the group", { groupId: group._id }));
  } catch (error) {
    console.error("Error leaving group:", error);
    res.status(500).json(formatResponse("Failed to leave group"));
  }
};

// Get group invite code
const getGroupInviteCode = async (req, res) => {
  const { groupId } = req.params;
  const userId = req.user.userId;

  try {
    // Use lean() to get plain object and avoid validation issues on read
    const group = await Group.findById(groupId).lean();

    if (!group) {
      return res.status(404).json(formatResponse("Group not found"));
    }

    // Check if user is admin or member
    const isAdmin = group.admin.toString() === userId;
    const isMember = group.users.some(
      (user) => user.toString() === userId
    );

    if (!isAdmin && !isMember) {
      return res
        .status(403)
        .json(formatResponse("You must be a member or admin to view the invite code"));
    }

    let inviteCode = group.inviteCode;

    if (!inviteCode) {
      // Generate invite code if it doesn't exist (for older groups)
      const generateInviteCode = () => {
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        let code = "";
        for (let i = 0; i < 6; i++) {
          code += chars.charAt(crypto.randomInt(chars.length));
        }
        return code;
      };

      let code = generateInviteCode();
      let isUnique = false;
      let attempts = 0;
      const maxAttempts = 10;

      while (!isUnique && attempts < maxAttempts) {
        const existingGroup = await Group.findOne({ inviteCode: code });
        if (!existingGroup) {
          isUnique = true;
        } else {
          code = generateInviteCode();
          attempts++;
        }
      }

      await Group.findByIdAndUpdate(
        groupId,
        { inviteCode: code },
        { runValidators: false, new: false }
      );
      
      inviteCode = code;
    }

    res.status(200).json(
      formatResponse("Invite code retrieved successfully", {
        inviteCode: inviteCode,
        groupId: group._id,
        groupName: group.name,
      })
    );
  } catch (err) {
    console.error("Error getting group invite code:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

// Join group using invite code
const joinGroupByInviteCode = async (req, res) => {
  const userId = req.user.userId;
  const { inviteCode } = req.body;

  try {
    if (typeof inviteCode !== "string" || !inviteCode.trim()) {
      return res.status(400).json(formatResponse("Invite code is required"));
    }

    // Find group by invite code
    const group = await Group.findOne({ inviteCode: inviteCode.trim().toUpperCase() });

    if (!group) {
      return res.status(404).json(formatResponse("Invalid invite code. Group not found."));
    }

    if (group.payoutStarted) {
      return res.status(400).json(formatResponse(STARTED_MESSAGE));
    }

    // Check if user is already a member
    if (group.users.some((user) => user.toString() === userId)) {
      return res
        .status(400)
        .json(formatResponse("You are already a member of this group"));
    }

    // Check if group is full
    if (group.users.length >= group.requiredMembers) {
      return res.status(400).json(formatResponse("This group is already full"));
    }

    // Check if there's already a pending request
    const existingRequest = await GroupJoinRequest.findOne({
      sender: userId,
      group: group._id,
      status: "pending",
    });

    if (existingRequest) {
      return res
        .status(400)
        .json(formatResponse("You already have a pending request for this group"));
    }

    // Create join request
    const groupJoinRequest = new GroupJoinRequest({
      sender: userId,
      group: group._id,
      requestType: "user_request",
    });
    await groupJoinRequest.save();

    // Add request to group
    group.joinRequests.push(groupJoinRequest._id);
    await group.save();

    const user = await User.findById(userId);
    const admin = await User.findById(group.admin);

    // Create notification for admin
    const notification = new Notification({
      user: group.admin,
      type: "Request",
      title: "Group Join Request",
      message: `${user.username} wants to join the group ${group.name} using invite code.`,
      groupJoinRequest: groupJoinRequest._id,
    });
    await notification.save();

    if (req.io) {
      req.io.to(group.admin.toString()).emit("groupJoinRequest", {
        notification,
        message: notification.message,
      });
    }

    res.status(200).json(
      formatResponse("Join request sent successfully", {
        groupId: group._id,
        groupName: group.name,
        requestId: groupJoinRequest._id,
      })
    );
  } catch (err) {
    console.error("Error joining group by invite code:", err);
    res
      .status(500)
      .json(formatResponse("Internal Server Error"));
  }
};

const deleteGroup = async (req, res) => {
  const { groupId } = req.body;
  const userId = req.user.userId;

  try {
    // Find the group by ID
    const group = await Group.findById(groupId);

    if (!group) {
      return res.status(404).json({ message: "Group not found" });
    }

    // Check if the user is the admin of the group
    if (group.admin.toString() !== userId) {
      return res
        .status(403)
        .json({ message: "You are not the admin of this group" });
    }

    // Deleting mid-rotation would wipe the payment history and strand the
    // members who paid in but haven't received their payout yet.
    if (group.payoutStarted) {
      return res.status(400).json(formatResponse("A group can't be deleted after payouts have started"));
    }

    // Remove group from all users
    await User.updateMany(
      { _id: { $in: group.users } },
      { $pull: { groups: groupId } }
    );

    // Remove all payments associated with the group
    await Payment.deleteMany({ group: groupId });

    // Remove any other references (e.g., events, join requests)
    await Event.deleteMany({ group: groupId });
    await GroupJoinRequest.deleteMany({ group: groupId });

    // Delete the group
    await group.deleteOne();

    res.status(200).json({ message: "Group deleted successfully" });
  } catch (error) {
    console.error("Error deleting group:", error);
    res.status(500).json({
      message: "Failed to delete group",
    });
  }
};

module.exports = {
  createGroup,
  joinGroup,
  inviteUserToGroup,
  respondToGroupJoinRequest,
  getAvailableGroups,
  getGroupDetails,
  startGroupPayouts,
  getGroupReceivers,
  swapUserMonths,
  getUserGroups,
  handleSwapRequest,
  updatePayoutSettings,
  updateGroupDescription,
  leaveGroup,
  deleteGroup,
  getGroupInviteCode,
  joinGroupByInviteCode,
};
