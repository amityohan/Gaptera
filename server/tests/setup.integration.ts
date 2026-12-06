process.env.NODE_ENV = 'test';
// Prevent integration tests from loading a live GEMINI_API_KEY from server/.env
// while still allowing MONGODB_URI / MONGODB_TEST_URI to load normally.
process.env.GEMINI_API_KEY = '';
