const express = require('express');
const router = express.Router();
const { MessagingResponse } = require('twilio').twiml;

let conversationHandler;

function init(handler) {
  conversationHandler = handler;
}

// ── Incoming WhatsApp Message Webhook ──
router.post('/webhook', async (req, res) => {
  try {
    const { From, Body, To, MessageSid, NumMedia } = req.body;

    console.log(`\n📨 Incoming WhatsApp Message`);
    console.log(`   From: ${From}`);
    console.log(`   Body: ${Body?.substring(0, 100)}`);
    console.log(`   SID:  ${MessageSid}`);

    if (!From || !Body) {
      return res.status(400).send('Missing From or Body');
    }

    // Process the message through conversation handler
    const responseText = await conversationHandler.handleIncoming(From, Body, To);

    // Respond with TwiML (fallback if handler didn't send via API)
    const twiml = new MessagingResponse();
    // Don't add message to TwiML since we send via API
    // twiml.message(responseText);

    res.type('text/xml');
    res.send(twiml.toString());

  } catch (error) {
    console.error('❌ Webhook error:', error);
    const twiml = new MessagingResponse();
    twiml.message('Sorry, something went wrong. Please try again in a moment.');
    res.type('text/xml');
    res.send(twiml.toString());
  }
});

// ── Status Callback (optional) ──
router.post('/status', (req, res) => {
  const { MessageSid, MessageStatus, To } = req.body;
  console.log(`📊 Status: ${MessageSid} -> ${MessageStatus} (${To})`);
  res.sendStatus(200);
});

module.exports = { router, init };
