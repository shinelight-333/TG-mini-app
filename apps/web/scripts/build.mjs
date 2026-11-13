// A shared local .env may use development for the API. Builds must always use production React.
process.env.NODE_ENV = 'production';
const { build } = await import('vite');
await build();
