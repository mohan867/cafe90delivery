import mongoose from 'mongoose';
import app from './app.js';
import { config } from './config.js';

await mongoose.connect(config.mongodbUri);
const server = app.listen(config.port, () => console.log(`Cafe90 Express API listening on http://127.0.0.1:${config.port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(async () => { await mongoose.disconnect(); process.exit(0); }));
