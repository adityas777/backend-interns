const mongoose = require("mongoose");

jest.setTimeout(30000);

beforeAll(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/waygood-test");
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});