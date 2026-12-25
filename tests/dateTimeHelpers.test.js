import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDistrictSlug,
  slugifySegment,
  getStateDistrictKey,
  getCurrentHourTimeString,
  parseTime24To12,
  formatTime12To24,
  formatTopBarDate,
  formatTopBarDateShort,
  formatTopBarTime,
  formatCommandPillDateTime,
  formatCommandPillDateTimeShort,
  buildCalendarCells,
  buildHolidaySeverityMap,
  matchesDistrict,
  clampViewYearMonth,
} from '../src/utils/dateTimeHelpers.js';

test('getCurrentHourTimeString returns current local hour with :00 minutes', () => {
  assert.equal(getDistrictSlug('Puri'), 'puri');
  assert.equal(getDistrictSlug('North Goa'), 'north-goa');
  assert.equal(slugifySegment('NCT of Delhi'), 'delhi');
  assert.equal(slugifySegment('Jammu & Kashmir'), 'jammu-and-kashmir');
  assert.equal(slugifySegment('Andaman & Nicobar Islands'), 'andaman-and-nicobar-islands');
  assert.equal(slugifySegment('Mahé District'), 'mahe');
  assert.equal(slugifySegment('District Aurangabad'), 'aurangabad');
  assert.equal(getStateDistrictKey('Bihar', 'Aurangabad'), 'bihar/aurangabad');
  assert.equal(getStateDistrictKey('Maharashtra', 'Aurangabad'), 'maharashtra/aurangabad');
  assert.notEqual(
    getStateDistrictKey('Bihar', 'Aurangabad'),
    getStateDistrictKey('Maharashtra', 'Aurangabad')
  );
  assert.equal(getCurrentHourTimeString(new Date(2026, 11, 12, 7, 45)), '07:00');
  assert.equal(getCurrentHourTimeString(new Date(2026, 11, 12, 0, 15)), '00:00');
  assert.equal(getCurrentHourTimeString(new Date(2026, 11, 12, 22, 55)), '22:00');
});

test('parseTime24To12 and formatTime12To24 convert 12-hour and 24-hour edges accurately', () => {
  assert.deepEqual(parseTime24To12('00:00'), { hour12: 12, period: 'AM' });
  assert.deepEqual(parseTime24To12('07:00'), { hour12: 7, period: 'AM' });
  assert.deepEqual(parseTime24To12('12:00'), { hour12: 12, period: 'PM' });
  assert.deepEqual(parseTime24To12('19:00'), { hour12: 7, period: 'PM' });

  assert.equal(formatTime12To24(12, 'AM'), '00:00');
  assert.equal(formatTime12To24(7, 'AM'), '07:00');
  assert.equal(formatTime12To24(12, 'PM'), '12:00');
  assert.equal(formatTime12To24(7, 'PM'), '19:00');
});

test('command pill date-time formatters output exact desktop and <480px short strings', () => {
  assert.equal(formatTopBarDate('2026-12-12', 2026), 'Sat, 12 Dec');
  assert.equal(formatTopBarDate('2026-12-13', 2026), 'Sun, 13 Dec');
  assert.equal(formatTopBarDate('2027-01-05', 2026), 'Tue, 5 Jan 2027');
  assert.equal(formatTopBarDateShort('2026-12-25', 2026), '25 Dec');
  assert.equal(formatTopBarDateShort('2027-01-05', 2026), '5 Jan 2027');
  assert.equal(formatTopBarTime('19:00'), '7 PM');
  assert.equal(formatTopBarTime('00:00'), '12 AM');
  assert.equal(formatTopBarTime('12:00'), '12 PM');

  assert.equal(formatCommandPillDateTime('2026-12-12', '19:00'), '12 Dec 2026 • 07:00 PM');
  assert.equal(formatCommandPillDateTime('2026-01-05', '00:00'), '05 Jan 2026 • 12:00 AM');

  assert.equal(formatCommandPillDateTimeShort('2026-12-12', '19:00'), '12 Dec • 7 PM');
  assert.equal(formatCommandPillDateTimeShort('2026-01-05', '00:00'), '5 Jan • 12 AM');
});

test('buildCalendarCells enforces Monday-start grids, 5 vs 6 rows, and 2026-2028 date bounds', () => {
  // December 2026: Dec 1 is Tuesday -> 1 leading day (Nov 30), 31 days -> 35 cells (5 rows)
  const dec2026 = buildCalendarCells(2026, 11);
  assert.equal(dec2026.length, 35);
  assert.equal(dec2026[0].dateStr, '2026-11-30');
  assert.equal(dec2026[0].isCurrentMonth, false);
  assert.equal(dec2026[0].isDisabled, false);
  assert.equal(dec2026[1].dateStr, '2026-12-01');
  assert.equal(dec2026[1].isCurrentMonth, true);

  // August 2026: Aug 1 is Saturday -> 5 leading days, 31 days -> 42 cells (6 rows)
  const aug2026 = buildCalendarCells(2026, 7);
  assert.equal(aug2026.length, 42);

  // January 2026 leading days in Dec 2025 must be disabled
  const jan2026 = buildCalendarCells(2026, 0);
  assert.equal(jan2026[0].dateStr, '2025-12-29');
  assert.equal(jan2026[0].isDisabled, true);
  const firstJan = jan2026.find((c) => c.dateStr === '2026-01-01');
  assert.equal(firstJan.isDisabled, false);

  // December 2028 ends on Sunday Dec 31 (35 cells, 0 trailing 2029 cells); verify Dec 31 enabled and 2029-01-01 disabled
  const dec2028 = buildCalendarCells(2028, 11);
  assert.equal(dec2028.length, 35);
  assert.equal(dec2028[34].dateStr, '2028-12-31');
  assert.equal(dec2028[34].isDisabled, false);
  const jan2029 = buildCalendarCells(2029, 0);
  const jan2029First = jan2029.find((c) => c.dateStr === '2029-01-01');
  assert.equal(jan2029First.isDisabled, true);

  assert.deepEqual(clampViewYearMonth(2025, 11), { year: 2026, month: 0 });
  assert.deepEqual(clampViewYearMonth(2029, 0), { year: 2028, month: 11 });
});

test('buildHolidaySeverityMap filters holidays using affected_districts rule and retains max boost', () => {
  const holidays = [
    { holiday_date: '2026-07-16', holiday_name: 'Ratha Yatra', affected_districts: ['Puri'], crowd_boost: 50 },
    { holiday_date: '2026-08-15', holiday_name: 'Independence Day', affected_districts: ['ALL'], crowd_boost: 30 },
    { holiday_date: '2026-10-20', holiday_name: 'Local Fair', affected_districts: ['Cuttack'], crowd_boost: 45 },
    { holiday_date: '2026-10-20', holiday_name: 'Diwali', affected_districts: ['ALL'], crowd_boost: 55 },
  ];

  assert.equal(matchesDistrict(['Puri'], 'Khordha'), false);
  assert.equal(matchesDistrict(['ALL'], 'Khordha'), true);
  assert.equal(matchesDistrict(['Puri'], ''), false);
  assert.equal(matchesDistrict(['ALL'], '   '), false);
  assert.equal(matchesDistrict([], ''), false);
  assert.equal(matchesDistrict([''], 'Puri'), false);

  const puriMap = buildHolidaySeverityMap(holidays, 'Puri');
  assert.equal(puriMap.get('2026-07-16'), 50);
  assert.equal(puriMap.get('2026-08-15'), 30);
  assert.equal(puriMap.get('2026-10-20'), 55);

  const khordhaMap = buildHolidaySeverityMap(holidays, 'Khordha');
  assert.equal(khordhaMap.has('2026-07-16'), false);
  assert.equal(khordhaMap.get('2026-08-15'), 30);
  assert.equal(khordhaMap.get('2026-10-20'), 55);
});
