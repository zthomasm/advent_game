import { createPostcard, games } from './games.js';
import { surprises } from './surprises.js';

const year = 2026;
const timeZone = 'America/Panama';
const dateParts = new Intl.DateTimeFormat('en', {
  timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
});
const dateLabel = new Intl.DateTimeFormat('es-PA', {
  timeZone, day: 'numeric', month: 'long',
});
const storageKey = 'diciembre-contigo-' + year;
const preview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  && new URLSearchParams(location.search).get('preview') === '1';

const states = {
  archived: { label: 'Abierta', icon: '✓' },
  today: { label: 'Hoy', icon: '✦' },
  locked: { label: 'Cerrada', icon: '○' },
  preview: { label: 'Vista previa', icon: '✦' },
};

class Door {
  constructor(day, surprise) {
    this.day = day;
    this.surprise = surprise;
  }

  state(date) {
    if (this.day <= 6 || date > this.dateNumber) return 'archived';
    return date === this.dateNumber ? 'today' : 'locked';
  }

  get dateNumber() {
    return year * 10000 + 1200 + this.day;
  }
}

class AdventCalendar {
  constructor() {
    const byDay = new Map(surprises.map(surprise => [surprise.day, surprise]));
    this.doors = Array.from({ length: 24 }, (_, index) => new Door(index + 1, byDay.get(index + 1)));
    this.grid = document.querySelector('#doors');
    this.todayLink = document.querySelector('#today-link');
    this.label = document.querySelector('#date-label');
    this.dialog = document.querySelector('#door-dialog');
    this.game = document.querySelector('#game');
    this.status = document.querySelector('#game-status');
    this.note = document.querySelector('#door-note');
    this.notePhoto = document.querySelector('#note-photo');
    this.completed = preview ? new Map() : this.loadProgress();
    this.dialog.addEventListener('close', () => {
      this.gameSession?.abort();
      if (this.opener?.isConnected && !this.opener.hidden) this.opener.focus();
      else this.grid.querySelector('button:not(:disabled)')?.focus();
    });
    this.todayLink.addEventListener('click', () => {
      const door = this.doors.find(door => door.state(this.dateNumber()) === 'today');
      if (door) this.open(door, this.todayLink);
    });
  }

  loadProgress() {
    try {
      const days = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      if (!Array.isArray(days)) return new Map();
      return new Map(days.map(entry => Array.isArray(entry) ? entry : [entry, null]));
    } catch {
      return new Map();
    }
  }

  dateNumber(now = new Date()) {
    const { year, month, day } = Object.fromEntries(dateParts.formatToParts(now).map(part => [part.type, Number(part.value)]));
    return year * 10000 + month * 100 + day;
  }

  update(now = new Date()) {
    const date = this.dateNumber(now);
    if (this.renderedDate === date) return;
    this.renderedDate = date;
    this.label.textContent = preview ? 'Vista previa local' : dateLabel.format(now) + ' · Panamá';
    this.todayLink.hidden = !this.doors.some(door => door.state(date) === 'today');
    this.grid.replaceChildren(...this.doors.map(door => this.renderDoor(door, door.state(date))));
  }

  renderDoor(door, state) {
    if (preview && state === 'locked') state = 'preview';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'door';
    button.dataset.state = state;
    button.disabled = state === 'locked';
    if (state === 'today') button.setAttribute('aria-current', 'date');
    const { label, icon } = states[state];
    button.setAttribute('aria-label', door.day + ' de diciembre, ' + label);
    button.innerHTML = '<span class="door-top"><span class="door-number"></span><span class="door-icon" aria-hidden="true"></span></span><span class="door-state"></span>';
    button.querySelector('.door-number').textContent = String(door.day).padStart(2, '0');
    button.querySelector('.door-icon').textContent = icon;
    button.querySelector('.door-state').textContent = label;
    button.addEventListener('click', () => this.open(door, button));
    return button;
  }

  open(door, opener) {
    if (this.dialog.open || (!preview && door.state(this.dateNumber()) === 'locked')) return;
    this.opener = opener;
    this.gameSession?.abort();
    this.gameSession = new AbortController();
    const surprise = door.surprise;
    this.dialog.querySelector('#door-date').textContent = door.day + ' DE DICIEMBRE';
    this.dialog.querySelector('#door-title').textContent = surprise?.title ?? 'Ventanita abierta';
    this.dialog.querySelector('#door-intro').textContent = surprise?.intro ?? 'Esta ventanita ya se abrió. Las sorpresas empiezan el 7 de diciembre.';
    this.game.replaceChildren();
    this.status.textContent = '';
    this.note.hidden = true;
    this.notePhoto.replaceChildren();
    if (surprise) this.mountGame(door);
    this.dialog.showModal();
  }

  mountGame(door) {
    const surprise = door.surprise;
    const savedReply = this.completed.get(door.day);
    this.note.textContent = surprise.replies?.[savedReply] ?? surprise.note ?? '';
    this.note.hidden = !this.completed.has(door.day) || !this.note.textContent;
    const signal = this.gameSession.signal;
    if (surprise.image && surprise.type !== 'photo') {
      this.game.append(createPostcard(surprise.image, signal));
    }
    const showNotePhoto = () => {
      if (surprise.noteImage && !this.notePhoto.firstElementChild) {
        this.notePhoto.append(createPostcard(surprise.noteImage, signal));
      }
    };
    if (!this.note.hidden) showNotePhoto();

    const GameType = games[surprise.type];
    const game = new GameType({
      root: this.game,
      status: this.status,
      signal,
      finish: replyIndex => {
        this.note.textContent = surprise.replies?.[replyIndex] ?? surprise.note;
        this.note.hidden = false;
        showNotePhoto();
        this.note.focus();
        this.completed.set(door.day, replyIndex ?? null);
        if (preview) return;
        try {
          localStorage.setItem(storageKey, JSON.stringify([...this.completed]));
        } catch {
          // The calendar is also playable with storage disabled.
        }
      },
    });
    game.mount(surprise);
  }

  start() {
    this.update();
    window.setInterval(() => this.update(), 1000);
    document.addEventListener('visibilitychange', () => this.update());
  }
}

new AdventCalendar().start();
