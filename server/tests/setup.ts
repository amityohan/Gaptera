process.env.NODE_ENV = 'test';
delete process.env.MONGODB_URI;
// Keep GEMINI_API_KEY defined as empty string so `import 'dotenv/config'`
// never loads a live API key from server/.env during mocked unit tests.
process.env.GEMINI_API_KEY = '';
