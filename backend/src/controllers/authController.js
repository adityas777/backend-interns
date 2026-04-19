const jwt = require("jsonwebtoken");

const env = require("../config/env");
const Student = require("../models/Student");
const asyncHandler = require("../utils/asyncHandler");
const HttpError = require("../utils/httpError");

function signToken(userId) {
  return jwt.sign({ sub: userId }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

const register = asyncHandler(async (req, res) => {
  const { fullName, email, password, role } = req.body;

  if (!fullName || !email || !password) {
    throw new HttpError(400, "fullName, email, and password are required.");
  }

  const existing = await Student.findOne({ email: email.toLowerCase().trim() });
  if (existing) {
    throw new HttpError(409, "An account with this email already exists.");
  }

  const student = await Student.create({
    fullName,
    email,
    password,
    role: role === "counselor" ? "counselor" : "student",
  });

  const token = signToken(student._id);

  res.status(201).json({
    success: true,
    data: {
      token,
      user: {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        role: student.role,
      },
    },
  });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new HttpError(400, "email and password are required.");
  }

  const student = await Student.findOne({ email: email.toLowerCase().trim() });
  if (!student) {
    throw new HttpError(401, "Invalid email or password.");
  }

  const passwordMatch = await student.comparePassword(password);
  if (!passwordMatch) {
    throw new HttpError(401, "Invalid email or password.");
  }

  const token = signToken(student._id);

  res.json({
    success: true,
    data: {
      token,
      user: {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        role: student.role,
      },
    },
  });
});

const me = asyncHandler(async (req, res) => {
  // req.user is attached by requireAuth middleware
  res.json({
    success: true,
    data: req.user,
  });
});

module.exports = {
  register,
  login,
  me,
};
