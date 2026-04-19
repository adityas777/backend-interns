require("./setup");
const request = require("supertest");
const app = require("../app");
const University = require("../models/University");
const Program = require("../models/Program");

// Helper: register a user and return their token
async function registerAndLogin(overrides = {}) {
  const payload = {
    fullName: "App Tester",
    email: "apptester@example.com",
    password: "Password123!",
    ...overrides,
  };
  const res = await request(app).post("/api/auth/register").send(payload);
  return res.body.data.token;
}

// Helper: seed a university + program and return the program _id
async function seedProgram() {
  const uni = await University.create({
    name: "Test University",
    country: "Canada",
    city: "Toronto",
  });
  const program = await Program.create({
    university: uni._id,
    universityName: uni.name,
    country: "Canada",
    city: "Toronto",
    title: "MSc Test Program",
    field: "Computer Science",
    degreeLevel: "master",
    tuitionFeeUsd: 20000,
    intakes: ["September"],
    minimumIelts: 6.5,
  });
  return { programId: program._id.toString(), universityId: uni._id.toString() };
}

describe("POST /api/applications", () => {
  it("creates an application for an authenticated student", async () => {
    const token = await registerAndLogin();
    const { programId } = await seedProgram();

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${token}`)
      .send({ programId, intake: "September" });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe("draft");
    expect(res.body.data.timeline).toHaveLength(1);
  });

  it("prevents duplicate applications (same student + program + intake)", async () => {
    const token = await registerAndLogin();
    const { programId } = await seedProgram();

    await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${token}`)
      .send({ programId, intake: "September" });

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${token}`)
      .send({ programId, intake: "September" });

    expect(res.status).toBe(409);
  });

  it("returns 400 when programId is missing", async () => {
    const token = await registerAndLogin();

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${token}`)
      .send({ intake: "September" });

    expect(res.status).toBe(400);
  });

  it("returns 401 without auth token", async () => {
    const { programId } = await seedProgram();

    const res = await request(app)
      .post("/api/applications")
      .send({ programId, intake: "September" });

    expect(res.status).toBe(401);
  });

  it("returns 404 for a non-existent program", async () => {
    const token = await registerAndLogin();
    const fakeId = "64a1b2c3d4e5f6a7b8c9d0e1";

    const res = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${token}`)
      .send({ programId: fakeId, intake: "September" });

    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/applications/:id/status", () => {
  it("transitions status from draft to submitted", async () => {
    const token = await registerAndLogin();
    const { programId } = await seedProgram();

    const createRes = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${token}`)
      .send({ programId, intake: "September" });

    const appId = createRes.body.data._id;

    const res = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "submitted", note: "Submitting now." });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("submitted");
    expect(res.body.data.timeline).toHaveLength(2);
  });

  it("rejects an invalid status transition with 422", async () => {
    const token = await registerAndLogin();
    const { programId } = await seedProgram();

    const createRes = await request(app)
      .post("/api/applications")
      .set("Authorization", `Bearer ${token}`)
      .send({ programId, intake: "September" });

    const appId = createRes.body.data._id;

    // draft → enrolled is not a valid transition
    const res = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "enrolled" });

    expect(res.status).toBe(422);
  });

  it("returns 404 for a non-existent application", async () => {
    const token = await registerAndLogin();
    const fakeId = "64a1b2c3d4e5f6a7b8c9d0e1";

    const res = await request(app)
      .patch(`/api/applications/${fakeId}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "submitted" });

    expect(res.status).toBe(404);
  });
});
