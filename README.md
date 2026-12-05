# Flack

## How to start the app

### 1. Backend (AdonisJS)
Open first terminal and go into `backend` folder:
```bash
cd backend
npm i
```
Copy .env.example put your password in .env and generate key:
```bash
cp .env.example .env
node ace generate:key
```
Run migrations and run backend: 
```bash
node ace migration:run
node ace db:seed
npm run dev
```

### 2. Frontend (Quasar)
Open second terminal and go into `frontend` folder and run:
```bash
cd frontend
npm i
npm run dev
```

### 3. Now you can use our app 
App is running at `http://localhost:9000`