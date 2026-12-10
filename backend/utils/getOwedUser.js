const getOwedUserForDate = (group) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0); // Set to start of day for comparison
  
  const owedSchedule = group.payoutSchedule.find((schedule) => {
    if (!schedule.payoutDate) return false;
    const payoutDate = new Date(schedule.payoutDate);
    payoutDate.setHours(0, 0, 0, 0);
    return payoutDate.getTime() === today.getTime();
  });
  
  return owedSchedule ? owedSchedule.user : null;
};

module.exports = getOwedUserForDate;
