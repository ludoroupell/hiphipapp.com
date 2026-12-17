/* Hip Hip! post-by calculator, for /when-to-post-a-birthday-card/.
   The last day to post a card first or second class so Royal Mail's aim gets it there by a date.

   The rules are the app's (app/Packages/ReminderPlanner/Sources/ReminderPlanner/Posting.swift),
   which made these three changes too on 8 December 2026 (board item c30). The app's PostingTests
   repeat the worked examples in check_post_by.js, so keep the two in step:
   - second class is delivered Monday to Friday only. Ofcom allowed this from 28 July 2025 and
     Royal Mail has been moving delivery offices over area by area since; where one hasn't moved
     yet, second class can still come on a Saturday, so counting weekdays is only ever earlier;
   - when the birthday isn't a delivery day (a Sunday, a bank holiday, or a Saturday for second
     class), the card has to arrive on the last delivery day before it, and the count starts there;
   - in the Christmas post, from the first Monday in December until the first delivery day after
     New Year, both services get a day more. Ofcom's targets don't apply then, and the extra day
     gives Royal Mail's own last posting dates for Christmas 2026 (Friday 18 December second
     class, Monday 21 December first class).
   First class: Monday to Saturday, aims for the next working day, so post 2 delivery days before
   the day it has to arrive, leaving a day spare. Second class: Monday to Friday, aims for within
   3 weekdays (Royal Mail's own table: posted on a Monday, due on the Thursday), so post 3
   delivery days before. Checked by design/website-directions/tools/check_post_by.js.

   England and Wales bank holidays, worked out by rule for any year as the app does, so nothing is
   loaded from another site. One-off holidays (a coronation, say) can't be predicted. */
(function (root) {
  "use strict";

  var DAY = 86400000;
  // Dates are UTC midnights, so time zones and clock changes never move them.
  function day(y, m, d) { return new Date(Date.UTC(y, m - 1, d)); }
  function addDays(date, n) { return new Date(date.getTime() + n * DAY); }
  function key(date) { return date.toISOString().slice(0, 10); }
  function weekday(date) { return date.getUTCDay(); } // 0 is Sunday, 6 is Saturday

  // Easter Sunday by the Gregorian computus (the anonymous algorithm given by Meeus), as in the app.
  function easterSunday(year) {
    var a = year % 19, b = Math.floor(year / 100), c = year % 100;
    var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    var g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4), k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31);
    var date = (h + l - 7 * m + 114) % 31 + 1;
    return day(year, month, date);
  }

  // The first Monday to Friday on or after a date that isn't already taken.
  function weekdayOnOrAfter(date, taken) {
    while (weekday(date) === 0 || weekday(date) === 6 || taken.indexOf(key(date)) !== -1) date = addDays(date, 1);
    return date;
  }

  function monday(which, month, year) {
    var date;
    if (which === "first") {
      date = day(year, month, 1);
      while (weekday(date) !== 1) date = addDays(date, 1);
    } else {
      date = day(year, month + 1, 0); // the last day of the month
      while (weekday(date) !== 1) date = addDays(date, -1);
    }
    return date;
  }

  var holidayCache = {};
  // England and Wales: New Year's Day, Good Friday, Easter Monday, the early May, spring and summer
  // bank holidays, Christmas Day and Boxing Day, with substitute days for any at a weekend.
  function bankHolidays(year) {
    if (holidayCache[year]) return holidayCache[year];
    var easter = easterSunday(year);
    var christmas = weekdayOnOrAfter(day(year, 12, 25), []);
    var days = [
      weekdayOnOrAfter(day(year, 1, 1), []),
      addDays(easter, -2),
      addDays(easter, 1),
      monday("first", 5, year),
      monday("last", 5, year),
      monday("last", 8, year),
      christmas,
      // When Christmas falls at a weekend its substitute comes first.
      weekdayOnOrAfter(day(year, 12, 26), [key(christmas)])
    ].map(key);
    holidayCache[year] = days;
    return days;
  }

  // No post on a bank holiday, nor on Christmas Day, Boxing Day or New Year's Day themselves,
  // even when one falls on a Saturday and the holiday moves to the Monday.
  function noPost(date) {
    var m = date.getUTCMonth() + 1, d = date.getUTCDate();
    if ((m === 12 && (d === 25 || d === 26)) || (m === 1 && d === 1)) return true;
    return bankHolidays(date.getUTCFullYear()).indexOf(key(date)) !== -1;
  }

  var SERVICES = {
    first: { days: 2, delivers: function (date) { return weekday(date) !== 0 && !noPost(date); } },
    second: { days: 3, delivers: function (date) { var w = weekday(date); return w !== 0 && w !== 6 && !noPost(date); } }
  };

  // The day the card has to arrive: the birthday, or the last delivery day before it.
  function arrivalDay(birthday, service) {
    var s = SERVICES[service], date = birthday;
    while (!s.delivers(date)) date = addDays(date, -1);
    return date;
  }

  // Whether a card arriving on this day travels in the Christmas post: from the first Monday in
  // December until the service's first delivery day after New Year's Day and its bank holiday.
  function christmasPost(arrival, service) {
    var s = SERVICES[service], year = arrival.getUTCFullYear(), month = arrival.getUTCMonth() + 1;
    if (month === 12) return arrival >= monday("first", 12, year);
    if (month !== 1) return false;
    var end = day(year, 1, 2);
    while (!s.delivers(end)) end = addDays(end, 1);
    return arrival <= end;
  }

  // The last day to post: the service's number of delivery days before the day it has to arrive,
  // and one more in the Christmas post.
  function lastPostingDay(birthday, service) {
    var s = SERVICES[service], date = arrivalDay(birthday, service);
    var left = s.days + (christmasPost(date, service) ? 1 : 0);
    while (left > 0) {
      date = addDays(date, -1);
      if (s.delivers(date)) left -= 1;
    }
    return date;
  }

  var api = { day: day, key: key, easterSunday: easterSunday, bankHolidays: bankHolidays, arrivalDay: arrivalDay, christmasPost: christmasPost, lastPostingDay: lastPostingDay };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  // ---- The page ----
  var form = document.querySelector("[data-post-by]");
  if (!form) return;
  var input = form.querySelector("input[type=date]");
  var said = form.querySelector(".calc-said");
  var stamps = {
    second: form.querySelector('[data-service="second"]'),
    first: form.querySelector('[data-service="first"]')
  };

  function todayLocal() {
    var now = new Date();
    return day(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  var thisYear = todayLocal().getUTCFullYear();
  var dayMonth = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  // "Thursday 14 January", with the year after it when it isn't this year (and no comma, as in British dates).
  function longDate(date) {
    var text = dayMonth.format(date).replace(",", "");
    return date.getUTCFullYear() === thisYear ? text : text + " " + date.getUTCFullYear();
  }
  function fromToday(date, today) {
    var n = Math.round((date - today) / DAY);
    if (n === 0) return "Today, before the last collection";
    if (n === 1) return "Tomorrow";
    if (n < 7) return "In " + n + " days";
    var weeks = Math.floor(n / 7), rest = n % 7;
    return "In " + weeks + (weeks === 1 ? " week" : " weeks") + (rest ? " and " + rest + (rest === 1 ? " day" : " days") : "");
  }

  function show(service, date, today) {
    var el = stamps[service];
    var late = date < today;
    el.classList.toggle("late", late);
    el.querySelector(".stamp-by").textContent = late ? "Too late for" : (key(date) === key(today) ? "Post" : "Post by");
    el.querySelector(".stamp-date").textContent = late ? (service === "first" ? "first class" : "second class") : (key(date) === key(today) ? "today" : longDate(date));
    el.querySelector(".stamp-when").textContent = late ? "The last day was " + longDate(date) : fromToday(date, today);
  }

  function parse(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
    return m ? day(+m[1], +m[2], +m[3]) : null;
  }

  function update() {
    var today = todayLocal();
    var birthday = parse(input.value);
    if (!birthday) { said.textContent = ""; return; }
    if (birthday < today) {
      said.textContent = "That day has been. Pick one from today on.";
      ["second", "first"].forEach(function (s) { show(s, addDays(today, -1), today); });
      return;
    }
    var second = lastPostingDay(birthday, "second"), first = lastPostingDay(birthday, "first");
    show("second", second, today);
    show("first", first, today);
    var when = longDate(birthday);
    if (first < today) {
      said.textContent = "It’s too late to post a card for " + when + ". Hand it over, or send a message on the day.";
    } else if (second < today) {
      said.textContent = "For " + when + ", it has to go first class now.";
    } else {
      said.textContent = "For " + when + ": second class by " + longDate(second) + ", or first class by " + longDate(first) + ".";
    }
    if (first >= today && christmasPost(arrivalDay(birthday, "first"), "first")) {
      said.textContent += " That allows a day more for the Christmas post.";
    }
  }

  var start = addDays(todayLocal(), 7);
  input.min = key(todayLocal());
  if (!input.value) input.value = key(start);
  input.addEventListener("input", update);
  input.addEventListener("change", update);
  form.addEventListener("submit", function (e) { e.preventDefault(); update(); });
  form.hidden = false;
  update();
})(this);
