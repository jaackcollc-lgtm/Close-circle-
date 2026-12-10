const multer = require("multer");
const path = require("path");

// Use memory storage — avoids local disk dependency on cloud hosts.
// Controllers can then upload to S3/Cloudinary or save base64 as needed.
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Only JPEG, PNG, and WebP images are allowed"), false);
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 1024 * 1024 * 5 }, // 5MB — reasonable for profile pics
  fileFilter,
});

module.exports = upload;
