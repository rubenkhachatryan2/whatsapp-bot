# 🔍 WhatsApp Domain Scanner Bot

**Lead generation through WhatsApp.** Users discover your bot → scan their domain → get instant audit results → become leads.

## How It Works

```
User finds bot → Opens WhatsApp → Sends domain
     ↓                                  ↓
QR code / link           Bot collects email + phone
                                         ↓
                           Real-time domain scan runs
                                         ↓
                         Results sent inside WhatsApp:
                         ✅ SEO audit
                         ✅ Security check
                         ✅ Performance analysis
                         ✅ Tech stack detection
                         ✅ Actionable recommendations
                                         ↓
                         Lead stored in database
                         Marketing team extracts → campaigns
```

## What Gets Scanned

| Category | Checks |
|----------|--------|
| **SEO** | Title, meta description, H1s, canonical URLs, Open Graph, structured data, alt text, internal/external links |
| **Security** | SSL certificate, SPF, DMARC, security headers (HSTS, CSP, X-Frame-Options, etc.) |
| **Performance** | Load time, page size, Google Lighthouse scores (with API key) |
| **Technology** | CMS detection (WordPress, Shopify, etc.), analytics tools, mobile responsiveness, server info |

## Quick Start

### 1. Install

```bash
git clone <repo>
cd whatsapp-domain-scanner-bot
npm install
```

### 2. Configure

```bash
cp .env.example .env
# Edit .env with your settings
```

### 3. Run

```bash
# Development (with auto-reload)
npm run dev

# Production
npm start
```

Server starts at `http://localhost:3000`

- **Test Chat**: `http://localhost:3000` — WhatsApp-style test interface
- **Admin Dashboard**: `http://localhost:3000/admin` — View/export leads
- **Webhook URL**: `POST http://localhost:3000/api/whatsapp/webhook`

### 4. Connect Twilio WhatsApp

#### Twilio Sandbox (for testing)

1. Create a [Twilio account](https://www.twilio.com/try-twilio)
2. Go to **Messaging → Try it out → Send a WhatsApp message**
3. Follow the sandbox instructions (send "join <word>" to the sandbox number)
4. Copy your Account SID and Auth Token to `.env`

#### Twilio Production

1. Apply for WhatsApp Business Profile through Twilio
2. Get your dedicated WhatsApp number
3. Set webhook URL to: `https://your-domain.com/api/whatsapp/webhook`
4. Set status callback to: `https://your-domain.com/api/whatsapp/status`

### 5. Expose Locally (for testing)

```bash
# Using ngrok
ngrok http 3000

# Copy the https URL and set it as your Twilio webhook:
# https://abc123.ngrok.io/api/whatsapp/webhook
```

## Bot Conversation Flow

```
1. User sends any message
   → Bot sends welcome + asks for email

2. User sends email (or "skip")
   → Bot saves email → asks for domain

3. User sends domain (e.g., example.com)
   → Bot scans domain (10-20 seconds)
   → Sends full report with:
     • Score out of 100
     • SEO analysis
     • Security findings
     • Performance metrics
     • Top 5 recommendations
     • Call-to-action (HELP/SCAN/FULL)

4. User replies:
   • "HELP" → Marked as hot lead, team notified
   • "SCAN" → Scan another domain
   • "FULL" → Request PDF report
   • "MENU" → Show options
   • Any domain → Auto-detect and scan
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/whatsapp/webhook` | Twilio WhatsApp webhook |
| POST | `/api/whatsapp/status` | Message status callback |
| POST | `/api/test/chat` | Test chat (simulates WhatsApp) |
| POST | `/api/scan` | Standalone domain scan |
| GET | `/api/admin/stats` | Dashboard statistics |
| GET | `/api/admin/leads` | List all leads |
| GET | `/api/admin/leads/:id` | Lead details + scans |
| PATCH | `/api/admin/leads/:id` | Update lead status |
| GET | `/api/admin/export/csv` | Export leads as CSV |
| GET | `/api/health` | Health check |

## Admin Dashboard

Access at `/admin` (requires username/password from `.env`).

Features:
- Real-time lead statistics
- Filter by status (New, Scanned, Hot Lead, Contacted)
- View scan details per lead
- Export all leads as CSV for WhatsApp campaign tools
- Click any lead to see full scan data

## Lead Statuses

| Status | Meaning |
|--------|---------|
| `new` | Just joined, no scan yet |
| `scanned` | Completed at least one scan |
| `hot_lead` | Replied "HELP" — wants to talk to team |
| `contacted` | Marketing team has reached out |

## Project Structure

```
├── src/
│   ├── server.js              # Express server + routes
│   ├── bot/
│   │   ├── ConversationHandler.js  # Conversation state machine
│   │   └── messages.js            # WhatsApp message templates
│   ├── scanner/
│   │   └── DomainScanner.js       # Domain scanning engine
│   ├── db/
│   │   └── database.js            # SQLite database + queries
│   └── routes/
│       ├── whatsapp.js            # Twilio webhook handlers
│       ├── admin.js               # Admin API + CSV export
│       └── scan.js                # Public scan API
├── public/
│   ├── index.html                 # WhatsApp test chat UI
│   └── admin.html                 # Admin dashboard
├── data/                          # SQLite database (auto-created)
├── .env.example
├── package.json
└── README.md
```

## Deployment

### Railway / Render / Fly.io

1. Push to GitHub
2. Connect to Railway/Render
3. Set environment variables from `.env.example`
4. Deploy — server starts automatically
5. Update Twilio webhook URL to your deployment URL

### Docker

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```

## WhatsApp Campaign Integration

Export leads from the admin dashboard as CSV, then import into:
- **WATI** — WhatsApp campaign tool
- **Respond.io** — Multi-channel messaging
- **Twilio** — Programmatic WhatsApp campaigns
- **Brevo (Sendinblue)** — WhatsApp + Email marketing
- **HubSpot** — CRM with WhatsApp integration

## Optional Enhancements

- Add Google PageSpeed API key in `.env` for Lighthouse scores
- Set up cron job for scheduled re-scans
- Add PDF report generation (using Puppeteer)
- Connect to CRM via webhook (HubSpot, Salesforce)
- Add referral tracking (unique QR codes per campaign)

## License

MIT
