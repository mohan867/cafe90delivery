# Cafe90 MERN Delivery

Cafe90 is a React/Vite frontend with an Express/Mongoose/MongoDB API.

## Prerequisites

- Node.js 20+
- MongoDB 6+

## Setup

```powershell
npm install
npm run install:all
Copy-Item backend\express\.env.example backend\express\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Set `MONGODB_URI` and `JWT_SECRET` in `backend/express/.env`. Use a random JWT secret of at least 32 characters.

## Run

```powershell
npm run seed
npm run dev
```

- Frontend: http://127.0.0.1:5173
- API: http://127.0.0.1:5000
- Health: http://127.0.0.1:5000/health

## Build and test

```powershell
npm run build
npm run test
npm run start
```

Seeded accounts:

- Admin: `admin@cafe90.com` / `admincafe90`
- Delivery: `delivery@cafe90.com` / `delivery123`
- Customer: `customer@cafe90.com` / `customer123`

Change all development credentials before production use. Never commit `.env` files or credentials.
