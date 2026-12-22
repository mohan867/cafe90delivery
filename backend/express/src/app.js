import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import api from './routes/api.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
app.use(cors({ origin(origin, callback) { if (!origin || config.frontendOrigins.includes(origin)) callback(null, true); else callback(new Error('Origin not allowed')); }, credentials: true }));
app.use('/api/v1', api);
app.get(['/','/health'], (_req, res) => res.json({ status: 'healthy', data: { status: 'healthy', service: 'Cafe 90s REST API', version: '1.0.0' }, message: 'Cafe 90s API is running' }));
app.use((req, res) => res.status(404).json({ error: { message: 'Resource not found', code: 'NOT_FOUND' }, message: 'Resource not found' }));
app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: { message: error.message || 'Internal server error', code: error.code || 'INTERNAL_SERVER_ERROR' }, message: error.message || 'Internal server error' }));

export default app;
