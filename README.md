# ISMS: Isulan Student Marketplace & Second-Hand Hub

ISMS is a student marketplace and second-hand hub for Isulan, Sultan Kudarat. Verified students can buy, sell, chat, and use vouchers. Built with React, TypeScript, Express and MySQL.

Capstone project for **Application Development and Emerging Technologies (ADET)**
by **Julianne Yesha A. Hapitan**, BSCS 3A, Sultan Kudarat State University, Isulan Campus.

## Features

- Student sign-up with a school ID photo and a captcha, checked by an admin against the school roster
- Student stores with products, photos, options and categories
- Cart and checkout (meet-up or delivery with a shipping fee), cash payment
- Vouchers: percent, fixed amount, or free shipping
- Chat between buyers and sellers, plus in-app notifications
- Order tracking, reviews, and platform ratings
- Admin panel: approvals, roster, stores, vouchers, customer support
- Public About page and password reset by email

## Tech stack

- Front end: React, Vite, TypeScript
- Back end: Express, TypeScript, mysql2
- Database: MySQL / MariaDB

## Setup

1. Install Node.js and MySQL (XAMPP works).
2. Create the database and load the schema:

~~~
mysql -u root -e "CREATE DATABASE isms"
mysql -u root isms < isms-schema.sql
~~~

3. Copy `.env.example` to `.env` and fill in the values (database, session secret, optional Gmail SMTP for password reset).
4. Install and run (use two terminals):

~~~
npm install
npm run server
npm run dev
~~~

5. Open http://localhost:5173. The API runs on http://localhost:3001.

To create an admin, sign up normally, then in the `users` table set `role = 'admin'` and `status = 'active'` for that account.

## Notes

This is a school project and has not been hardened for public hosting.
Never commit `.env` or the `server/private-uploads` folder (student ID photos).
