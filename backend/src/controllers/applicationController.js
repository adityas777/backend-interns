const Application = require("../models/Application");
const Program = require("../models/Program");
const { validStatusTransitions } = require("../config/constants");
const asyncHandler = require("../utils/asyncHandler");
const HttpError = require("../utils/httpError");

const listApplications = asyncHandler(async (req, res) => {
  const { studentId, status } = req.query;
  const filters = {};

  if (studentId) {
    filters.student = studentId;
  }

  if (status) {
    filters.status = status;
  }

  const applications = await Application.find(filters)
    .populate("student", "fullName email role")
    .populate("program", "title degreeLevel tuitionFeeUsd")
    .populate("university", "name country city")
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    data: applications,
  });
});

const createApplication = asyncHandler(async (req, res) => {
  const { programId, intake, note } = req.body;

  if (!programId || !intake) {
    throw new HttpError(400, "programId and intake are required.");
  }

  const program = await Program.findById(programId).lean();
  if (!program) {
    throw new HttpError(404, "Program not found.");
  }

  // Prevent duplicate applications for the same student + program + intake
  const duplicate = await Application.findOne({
    student: req.user._id,
    program: programId,
    intake,
  });
  if (duplicate) {
    throw new HttpError(
      409,
      "You have already applied to this program for the selected intake."
    );
  }

  const application = await Application.create({
    student: req.user._id,
    program: programId,
    university: program.university,
    destinationCountry: program.country,
    intake,
    status: "draft",
    timeline: [{ status: "draft", note: note || "Application created." }],
  });

  res.status(201).json({
    success: true,
    data: application,
  });
});

const updateApplicationStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, note } = req.body;

  if (!status) {
    throw new HttpError(400, "status is required.");
  }

  const application = await Application.findById(id);
  if (!application) {
    throw new HttpError(404, "Application not found.");
  }

  // Counselors can update any application; students can only update their own
  if (
    req.user.role !== "counselor" &&
    application.student.toString() !== req.user._id.toString()
  ) {
    throw new HttpError(403, "You are not authorised to update this application.");
  }

  const allowedNext = validStatusTransitions[application.status] || [];
  if (!allowedNext.includes(status)) {
    throw new HttpError(
      422,
      `Cannot transition from "${application.status}" to "${status}". Allowed: [${allowedNext.join(", ") || "none"}].`
    );
  }

  application.status = status;
  application.timeline.push({
    status,
    note: note || `Status updated to ${status}.`,
    changedAt: new Date(),
  });

  await application.save();

  res.json({
    success: true,
    data: application,
  });
});

module.exports = {
  createApplication,
  listApplications,
  updateApplicationStatus,
};
