import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 5000),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cafe90',
  jwtSecret: process.env.JWT_SECRET || 'dev_only_jwt_secret_cafe90_change_in_production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  environment: process.env.ENVIRONMENT || 'development',
  frontendOrigins: (process.env.FRONTEND_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  restaurantLat: Number(process.env.RESTAURANT_LAT || 11.2447993),
  restaurantLng: Number(process.env.RESTAURANT_LNG || 77.5172581),
};
