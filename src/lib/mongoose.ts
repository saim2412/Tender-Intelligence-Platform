import "server-only";
import mongoose from "mongoose";

const globalForMongoose = globalThis as typeof globalThis & {
  mongooseConnection?: Promise<typeof mongoose>;
};

export async function connectMongoose() {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (!process.env.MONGODB_URI) throw new Error("Missing MONGODB_URI.");
  if (!globalForMongoose.mongooseConnection) {
    globalForMongoose.mongooseConnection = mongoose.connect(process.env.MONGODB_URI, {
      dbName: process.env.MONGODB_DB || "tenderguide",
      serverSelectionTimeoutMS: 10_000,
      connectTimeoutMS: 10_000,
    }).catch((error: unknown) => {
      delete globalForMongoose.mongooseConnection;
      throw error;
    });
  }
  return globalForMongoose.mongooseConnection;
}
