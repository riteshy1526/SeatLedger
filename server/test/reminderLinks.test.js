const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getPublicBaseUrl,
  getReminderPaymentLink,
} = require('../src/utils/reminderLinks');

test('allows reminders to be sent without a payment link when no public URL is configured', () => {
  assert.equal(getPublicBaseUrl(''), null);
  assert.equal(getReminderPaymentLink(null, 'fee123'), null);
});

test('builds payment links from a valid public frontend URL', () => {
  assert.equal(
    getReminderPaymentLink('https://seatledger.example/', 'fee123'),
    'https://seatledger.example/pay/fee123'
  );
  assert.equal(getPublicBaseUrl('javascript:alert(1)'), null);
});
