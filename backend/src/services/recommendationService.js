const mongoose = require("mongoose");

const Program = require("../models/Program");
const Student = require("../models/Student");
const HttpError = require("../utils/httpError");

/**
 * Builds program recommendations for a student using a MongoDB aggregation
 * pipeline. Scoring weights:
 *   - Country match          : 35 pts
 *   - Field alignment        : 30 pts  (case-insensitive substring)
 *   - Within budget          : 20 pts
 *   - Preferred intake match : 10 pts
 *   - IELTS score sufficient :  5 pts
 *
 * Index used: Program compound index on (country, degreeLevel, field, tuitionFeeUsd)
 * The $match stage on country leverages that index for the initial filter.
 */
async function buildProgramRecommendations(studentId) {
  const student = await Student.findById(studentId).lean();

  if (!student) {
    throw new HttpError(404, "Student not found.");
  }

  const {
    targetCountries = [],
    interestedFields = [],
    maxBudgetUsd = 0,
    preferredIntake = "",
    englishTest = {},
  } = student;

  const ieltsScore = englishTest.score || 0;

  // Build $or conditions for field matching (case-insensitive substring)
  const fieldConditions = interestedFields.map((f) => ({
    field: { $regex: f, $options: "i" },
  }));

  const pipeline = [
    // Stage 1: narrow to target countries first (uses compound index)
    {
      $match: {
        ...(targetCountries.length > 0 && { country: { $in: targetCountries } }),
      },
    },

    // Stage 2: compute match score and collect reasons
    {
      $addFields: {
        countryMatch: {
          $cond: [{ $in: ["$country", targetCountries] }, 35, 0],
        },
        fieldMatch: {
          $cond: [
            fieldConditions.length > 0
              ? {
                  $or: fieldConditions.map((fc) => ({
                    $regexMatch: { input: "$field", regex: fc.field.$regex, options: "i" },
                  })),
                }
              : false,
            30,
            0,
          ],
        },
        budgetMatch: {
          $cond: [{ $lte: ["$tuitionFeeUsd", maxBudgetUsd] }, 20, 0],
        },
        intakeMatch: {
          $cond: [
            preferredIntake
              ? { $in: [preferredIntake, "$intakes"] }
              : false,
            10,
            0,
          ],
        },
        ieltsMatch: {
          $cond: [{ $gte: [ieltsScore, "$minimumIelts"] }, 5, 0],
        },
      },
    },

    // Stage 3: sum the score
    {
      $addFields: {
        matchScore: {
          $add: [
            "$countryMatch",
            "$fieldMatch",
            "$budgetMatch",
            "$intakeMatch",
            "$ieltsMatch",
          ],
        },
      },
    },

    // Stage 4: only surface programs with at least one matching signal
    { $match: { matchScore: { $gt: 0 } } },

    // Stage 5: sort by score descending, then cheapest first as tiebreaker
    { $sort: { matchScore: -1, tuitionFeeUsd: 1 } },

    // Stage 6: top 5
    { $limit: 5 },

    // Stage 7: join university details
    {
      $lookup: {
        from: "universities",
        localField: "university",
        foreignField: "_id",
        as: "universityDetails",
      },
    },
    { $unwind: { path: "$universityDetails", preserveNullAndEmpty: true } },

    // Stage 8: shape the output
    {
      $project: {
        _id: 1,
        title: 1,
        field: 1,
        degreeLevel: 1,
        country: 1,
        city: 1,
        tuitionFeeUsd: 1,
        intakes: 1,
        minimumIelts: 1,
        scholarshipAvailable: 1,
        stem: 1,
        durationMonths: 1,
        universityName: 1,
        "universityDetails.qsRanking": 1,
        "universityDetails.websiteUrl": 1,
        matchScore: 1,
        reasons: {
          $filter: {
            input: [
              {
                $cond: [
                  { $gt: ["$countryMatch", 0] },
                  { $concat: ["Preferred country match: ", "$country"] },
                  "$$REMOVE",
                ],
              },
              {
                $cond: [
                  { $gt: ["$fieldMatch", 0] },
                  { $concat: ["Field alignment: ", "$field"] },
                  "$$REMOVE",
                ],
              },
              {
                $cond: [
                  { $gt: ["$budgetMatch", 0] },
                  "Within budget range",
                  "$$REMOVE",
                ],
              },
              {
                $cond: [
                  { $gt: ["$intakeMatch", 0] },
                  {
                    $concat: [
                      "Preferred intake available: ",
                      preferredIntake || "",
                    ],
                  },
                  "$$REMOVE",
                ],
              },
              {
                $cond: [
                  { $gt: ["$ieltsMatch", 0] },
                  "English test score meets requirement",
                  "$$REMOVE",
                ],
              },
            ],
            as: "r",
            cond: { $ne: ["$$r", null] },
          },
        },
      },
    },
  ];

  const recommendations = await Program.aggregate(pipeline);

  return {
    data: {
      student: {
        id: student._id,
        fullName: student.fullName,
        targetCountries,
        interestedFields,
        preferredIntake,
        maxBudgetUsd,
        ieltsScore,
      },
      recommendations,
    },
    meta: {
      total: recommendations.length,
    },
  };
}

module.exports = {
  buildProgramRecommendations,
};
