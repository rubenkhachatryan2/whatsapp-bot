const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../../data/db.json');

let data = {
  leads: [],
  scans: [],
  conversations: [],
  _nextLeadId: 1,
  _nextScanId: 1,
  _nextConvoId: 1,
};

function load() {
  try {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(DB_PATH)) {
      data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    }
  } catch (err) {
    console.error('DB load error, starting fresh:', err.message);
  }
}

function save() {
  try {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('DB save error:', err.message);
  }
}

function getDb() {
  load();
  return data;
}

// ── Lead Operations ──

function findOrCreateLead(phone) {
  let lead = data.leads.find(l => l.phone === phone);
  if (lead) return lead;

  lead = {
    id: data._nextLeadId++,
    phone,
    email: null,
    name: null,
    status: 'new',
    source: 'whatsapp',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  data.leads.push(lead);
  save();
  return lead;
}

function updateLead(id, updates) {
  const lead = data.leads.find(l => l.id === id);
  if (!lead) return;
  for (const [key, val] of Object.entries(updates)) {
    if (['email', 'name', 'status', 'source'].includes(key) && val !== undefined) {
      lead[key] = val;
    }
  }
  lead.updated_at = new Date().toISOString();
  save();
}

function getAllLeads({ status, limit = 100, offset = 0 } = {}) {
  let filtered = [...data.leads];
  if (status) filtered = filtered.filter(l => l.status === status);
  filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return filtered.slice(offset, offset + limit).map(l => ({
    ...l,
    scan_count: data.scans.filter(s => s.lead_id === l.id).length,
  }));
}

function getLeadCount() {
  return data.leads.length;
}

function getLeadStats() {
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);

  return {
    total: data.leads.length,
    withEmail: data.leads.filter(l => l.email).length,
    scansCompleted: data.scans.filter(s => s.status === 'completed').length,
    today: data.leads.filter(l => l.created_at.startsWith(todayStr)).length,
    thisWeek: data.leads.filter(l => new Date(l.created_at) >= weekAgo).length,
  };
}

// ── Scan Operations ──

function createScan(leadId, domain) {
  const scan = {
    id: data._nextScanId++,
    lead_id: leadId,
    domain,
    scan_data: null,
    score: null,
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  data.scans.push(scan);
  save();
  return scan;
}

function updateScan(id, updates) {
  const scan = data.scans.find(s => s.id === id);
  if (!scan) return;
  if (updates.scanData) scan.scan_data = updates.scanData;
  if (updates.score !== undefined) scan.score = updates.score;
  if (updates.status) scan.status = updates.status;
  save();
}

function getScansForLead(leadId) {
  return data.scans
    .filter(s => s.lead_id === leadId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

// ── Conversation State ──

function getConversation(phone) {
  return data.conversations
    .filter(c => c.phone === phone)
    .sort((a, b) => new Date(b.last_activity) - new Date(a.last_activity))[0] || null;
}

function upsertConversation(phone, step, context = {}) {
  let convo = data.conversations.find(c => c.phone === phone);
  if (convo) {
    convo.step = step;
    convo.context = JSON.stringify(context);
    convo.last_activity = new Date().toISOString();
  } else {
    convo = {
      id: data._nextConvoId++,
      phone,
      step,
      context: JSON.stringify(context),
      last_activity: new Date().toISOString(),
    };
    data.conversations.push(convo);
  }
  save();
}

// Initialize
load();
console.log(`✅ Database loaded (${data.leads.length} leads, ${data.scans.length} scans)`);

module.exports = {
  getDb,
  findOrCreateLead,
  updateLead,
  getAllLeads,
  getLeadCount,
  getLeadStats,
  createScan,
  updateScan,
  getScansForLead,
  getConversation,
  upsertConversation,
};
