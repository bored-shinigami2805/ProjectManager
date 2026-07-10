// Runs before any test module is evaluated, so env.ts sees a valid config when
// the app is imported. These are throwaway values that never leave the process.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-that-is-clearly-long-enough-000";
process.env.REFRESH_SECRET = "test-refresh-secret-distinct-and-long-enough-1";
process.env.CLIENT_ORIGIN = "http://localhost:5173";
process.env.MONGODB_URI = "mongodb://placeholder/kanbo-test";
