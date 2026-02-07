const express = require('express');
const router = express.Router();
const DomainScanner = require('../scanner/DomainScanner');

// ── Scan a domain (public API) ──
router.post('/scan', async (req, res) => {
  try {
    const { domain } = req.body;

    if (!domain) {
      return res.status(400).json({ success: false, error: 'Domain is required' });
    }

    // Basic domain validation
    const cleaned = domain.trim().toLowerCase()
      .replace(/^(https?:\/\/)/, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '');

    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z]{2,})+$/.test(cleaned)) {
      return res.status(400).json({ success: false, error: 'Invalid domain format' });
    }

    const scanner = new DomainScanner(cleaned);
    const results = await scanner.scan();

    res.json({ success: true, data: results });

  } catch (err) {
    console.error('Scan API error:', err);
    res.status(500).json({ success: false, error: 'Scan failed: ' + err.message });
  }
});

module.exports = router;
