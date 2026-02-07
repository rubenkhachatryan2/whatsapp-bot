const express = require('express');
const router = express.Router();
const db = require('../db/database');


// ── Simple Basic Auth Middleware ──
function adminAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Basic ')) {
    res.set('WWW-Authenticate', 'Basic realm="Admin"');
    return res.status(401).send('Authentication required');
  }

  const decoded = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
  const [user, pass] = decoded.split(':');

  if (user === process.env.ADMIN_USERNAME && pass === process.env.ADMIN_PASSWORD) {
    return next();
  }

  res.set('WWW-Authenticate', 'Basic realm="Admin"');
  return res.status(401).send('Invalid credentials');
}

router.use(adminAuth);

// ── Dashboard Stats ──
router.get('/stats', (req, res) => {
  try {
    const stats = db.getLeadStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── List Leads ──
router.get('/leads', (req, res) => {
  try {
    const { status, limit = 100, offset = 0 } = req.query;
    const leads = db.getAllLeads({ status, limit: parseInt(limit), offset: parseInt(offset) });
    const total = db.getLeadCount();
    res.json({ success: true, data: leads, total, limit: parseInt(limit), offset: parseInt(offset) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── Get Lead Details + Scans ──
router.get('/leads/:id', (req, res) => {
  try {
    const dbInstance = db.getDb();
    const lead = dbInstance.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });

    const scans = db.getScansForLead(lead.id);
    const parsedScans = scans.map(s => ({
      ...s,
      scan_data: s.scan_data ? JSON.parse(s.scan_data) : null,
    }));

    res.json({ success: true, data: { ...lead, scans: parsedScans } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── Update Lead Status ──
router.patch('/leads/:id', (req, res) => {
  try {
    const { status, name } = req.body;
    db.updateLead(parseInt(req.params.id), { status, name });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── Export Leads as CSV ──
router.get('/export/csv', (req, res) => {
  try {
    const leads = db.getAllLeads({ limit: 10000 });

    const headers = ['ID', 'Phone', 'Email', 'Name', 'Status', 'Source', 'Scans', 'Created', 'Updated'];
    const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = leads.map(l =>
      [l.id, l.phone, l.email, l.name, l.status, l.source, l.scan_count, l.created_at, l.updated_at].map(escCsv).join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');

    res.set('Content-Type', 'text/csv');
    res.set('Content-Disposition', `attachment; filename="leads-${new Date().toISOString().split('T')[0]}.csv"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
