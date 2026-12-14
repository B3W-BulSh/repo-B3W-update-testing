import test from 'node:test';
import assert from 'node:assert/strict';
import { customerEnglish } from '../../locales/customerEnglish.js';
import { HELP_TOPICS, searchHelp } from '../../data/helpTopics.js';
import { bookingSizes, durations } from '../../data/bookingOptions.js';
const translate = text => customerEnglish[text] ?? text;
test('customer size, duration and all help content have English translations', () => {
  const labels = [...durations, ...bookingSizes.flatMap(size => [size.name, size.description]), ...HELP_TOPICS.flatMap(topic => [topic.title, topic.summary, ...topic.faqs.flatMap(faq => [faq.q, ...faq.a])])];
  for (const label of labels) assert.ok(customerEnglish[label], `Missing English: ${label}`);
});
test('help search finds English answers while preserving Vietnamese search and stable topic links', () => {
  const english = searchHelp('deposit refund', translate);
  assert.ok(english.some(result => result.topic.id === 'gia-han' && result.faq.id === 'hoan-coc'));
  assert.ok(searchHelp('hoàn cọc').length > 0);
  assert.equal(searchHelp('hoan coc?')[0].faq.id, 'hoan-coc');
  assert.equal(searchHelp('gia han')[0].faq.id, 'gia-han');
  assert.equal(searchHelp('doi ma pin')[0].faq.id, 'xem-pin');
  assert.equal(searchHelp('unfindablekeyword', translate).length, 0);
});
