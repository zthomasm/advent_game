function shuffled(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

class Game {
  constructor({ root, status, finish, signal }) {
    Object.assign(this, { root, status, finish, signal });
  }

  button(label, action, container = this.root) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'game-button';
    button.textContent = label;
    button.addEventListener('click', action, { signal: this.signal });
    container.append(button);
    return button;
  }

  controls(className = 'game-controls') {
    const controls = document.createElement('div');
    controls.className = className;
    this.root.append(controls);
    return controls;
  }

  say(message) {
    this.status.textContent = message;
  }

  complete(replyIndex) {
    this.root.querySelectorAll('button').forEach(button => { button.disabled = true; });
    this.say('¡Ventanita abierta!');
    this.finish(replyIndex);
  }
}

class ScratchGame extends Game {
  mount() {
    const card = document.createElement('div');
    card.className = 'scratch';
    card.innerHTML = '<div class="flag" role="img" aria-label="Bandera de Panamá" aria-hidden="true"><span>★</span><span></span><span></span><span>★</span></div><canvas width="300" height="200" aria-hidden="true"></canvas>';
    this.root.append(card);
    const flag = card.firstElementChild;
    const canvas = card.lastElementChild;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const reveal = () => {
      canvas.remove();
      card.hidden = false;
      flag.removeAttribute('aria-hidden');
      this.complete();
    };
    this.button('Descubrir la bandera', reveal);
    if (!context) {
      card.hidden = true;
      return;
    }

    const gradient = context.createLinearGradient(0, 0, 300, 200);
    gradient.addColorStop(0, '#a4426c');
    gradient.addColorStop(1, '#4e3a79');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 300, 200);
    context.fillStyle = '#fff6e8';
    context.font = 'bold 22px system-ui';
    context.textAlign = 'center';
    context.fillText('✦  Raspa aquí  ✦', 150, 108);
    context.globalCompositeOperation = 'destination-out';
    context.lineWidth = 32;
    context.lineCap = 'round';

    let pointer;
    let previous;
    const scratch = event => {
      const bounds = canvas.getBoundingClientRect();
      const point = [(event.clientX - bounds.left) * 300 / bounds.width,
        (event.clientY - bounds.top) * 200 / bounds.height];
      context.beginPath();
      context.moveTo(...(previous ?? point));
      context.lineTo(point[0] + .01, point[1]);
      context.stroke();
      previous = point;
    };
    const check = () => {
      const pixels = context.getImageData(0, 0, 300, 200).data;
      let cleared = 0;
      for (let index = 3; index < pixels.length; index += 4) {
        if (pixels[index] === 0) cleared++;
      }
      if (cleared >= 300 * 200 * .42) reveal();
    };
    const options = { signal: this.signal };
    canvas.addEventListener('pointerdown', event => {
      if (pointer !== undefined || event.button !== 0) return;
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
      scratch(event);
    }, options);
    canvas.addEventListener('pointermove', event => {
      if (event.pointerId === pointer) scratch(event);
    }, options);
    canvas.addEventListener('lostpointercapture', event => {
      if (event.pointerId !== pointer) return;
      pointer = undefined;
      previous = undefined;
      check();
    }, options);
  }
}

class ChoiceGame extends Game {
  mount({ options }) {
    const controls = this.controls();
    for (const [index, option] of options.entries()) {
      this.button(option, () => this.complete(index), controls);
    }
  }
}

class LetterGame extends Game {
  mount({ action, seal }) {
    const button = this.button(action, () => {
      button.classList.add('unsealed');
      this.complete();
    });
    button.classList.add('letter');
    const icon = document.createElement('span');
    icon.textContent = seal;
    icon.setAttribute('aria-hidden', 'true');
    button.prepend(icon);
  }
}

export function createPostcard(image, signal) {
  const postcard = document.createElement('figure');
  postcard.className = 'postcard';
  const photo = document.createElement('img');
  photo.alt = image.alt;
  photo.width = image.width;
  photo.height = image.height;
  photo.referrerPolicy = 'no-referrer';
  photo.decoding = 'async';
  const caption = document.createElement('figcaption');
  const source = document.createElement('a');
  source.href = image.source;
  source.textContent = image.credit;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  photo.addEventListener('error', () => {
    photo.hidden = true;
    source.textContent = 'Ver foto en Wikimedia Commons (' + image.credit + ')';
  }, { once: true, signal });
  photo.src = image.src;
  caption.append(source);
  if (image.licenseUrl) {
    const license = document.createElement('a');
    license.href = image.licenseUrl;
    license.textContent = image.license;
    license.target = '_blank';
    license.rel = 'noopener noreferrer';
    caption.append(' · ', license);
  } else {
    caption.append(' · ' + image.license);
  }
  postcard.append(photo, caption);
  return postcard;
}

class PhotoGame extends Game {
  mount({ image, action }) {
    const postcard = createPostcard(image, this.signal);
    this.root.append(postcard);
    this.button(action, () => {
      postcard.classList.add('turned');
      this.complete();
    });
  }
}

class MatchGame extends Game {
  mount({ pairs }) {
    const board = this.controls('match-board');
    const left = this.column(board);
    const right = this.column(board);
    const sources = [];
    let active;
    let dragging;
    let matched = 0;
    const select = index => {
      sources[active]?.setAttribute('aria-pressed', 'false');
      active = index;
      sources[index].setAttribute('aria-pressed', 'true');
      this.say('Ahora busca su pareja.');
    };
    const connect = (index, target) => {
      if (active === undefined || target.disabled) return;
      if (index !== active) {
        this.say('Prueba con otra pareja.');
        return;
      }
      const source = sources[active];
      source.disabled = target.disabled = true;
      source.classList.add('paired');
      target.classList.add('paired');
      source.setAttribute('aria-pressed', 'false');
      active = undefined;
      matched++;
      if (matched === pairs.length) this.complete();
      else this.say(matched + ' de ' + pairs.length + ' parejas.');
    };
    const options = { signal: this.signal };
    pairs.forEach(([label], index) => {
      const source = this.button(label, () => select(index), left);
      sources.push(source);
      source.setAttribute('aria-pressed', 'false');
      source.draggable = true;
      source.addEventListener('dragstart', event => {
        if (source.disabled) {
          event.preventDefault();
          return;
        }
        dragging = index;
        select(index);
        event.dataTransfer.setData('text/plain', label);
        event.dataTransfer.effectAllowed = 'link';
      }, options);
      source.addEventListener('dragend', () => { dragging = undefined; }, options);
    });
    const targets = pairs.map(([, label], index) => ({ label, index }));
    for (const { label, index } of shuffled(targets)) {
      const target = this.button(label, () => {
        if (active === undefined) this.say('Elige primero un detalle de la izquierda.');
        else connect(index, target);
      }, right);
      target.addEventListener('dragover', event => {
        if (dragging !== undefined && !target.disabled) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'link';
        }
      }, options);
      target.addEventListener('drop', event => {
        if (dragging === undefined) return;
        event.preventDefault();
        connect(index, target);
      }, options);
    }
  }

  column(board) {
    const column = document.createElement('div');
    board.append(column);
    return column;
  }
}

class OrderGame extends Game {
  mount({ steps, word }) {
    const solution = steps ?? [...word];
    const controls = this.controls();
    let position = 0;
    for (const item of shuffled(solution)) {
      const button = this.button(item, () => {
        if (item !== solution[position]) {
          this.say(word ? 'Prueba con otra letra.' : 'Prueba con otro paso.');
          return;
        }
        button.disabled = true;
        position++;
        if (position === solution.length) this.complete();
        else this.say(solution.slice(0, position).join(word ? '' : ' → '));
      }, controls);
    }
  }
}

class FindGame extends Game {
  mount({ tiles, target }) {
    const controls = this.controls();
    const total = tiles.filter(tile => tile === target).length;
    let found = 0;
    for (const [index, tile] of shuffled(tiles).entries()) {
      const button = this.button(tile, () => {
        button.disabled = true;
        if (tile !== target) {
          this.say('Aquí no hay. Sigue buscando.');
          return;
        }
        button.textContent = '✓ ' + tile;
        found++;
        if (found === total) this.complete();
        else this.say(found + ' de ' + total);
      }, controls);
      button.setAttribute('aria-label', 'Casilla ' + (index + 1) + ', ' + tile);
    }
  }
}

class MemoryGame extends Game {
  mount({ pairs }) {
    const controls = this.controls('memory');
    let first;
    let mismatch;
    let matched = 0;

    const hide = card => {
      card.button.textContent = '✦';
      card.button.setAttribute('aria-label', 'Carta ' + card.position + ', boca abajo');
    };

    for (const [index, [symbol, label]] of shuffled([...pairs, ...pairs]).entries()) {
      const card = { symbol, label, position: index + 1 };
      card.button = this.button('✦', () => {
        if (card === first || mismatch?.includes(card)) return;
        if (mismatch) {
          mismatch.forEach(hide);
          mismatch = undefined;
        }
        card.button.textContent = symbol;
        card.button.setAttribute('aria-label', 'Carta ' + card.position + ', ' + label);
        if (!first) {
          first = card;
          this.say('Busca su pareja.');
          return;
        }
        if (first.symbol === card.symbol) {
          first.button.disabled = card.button.disabled = true;
          matched++;
          if (matched === pairs.length) this.complete();
          else this.say(matched + ' de ' + pairs.length + ' parejas.');
        } else {
          mismatch = [first, card];
          this.say('Son distintas. Toca otra carta para seguir.');
        }
        first = undefined;
      }, controls);
      hide(card);
    }
  }
}

class PatternGame extends Game {
  mount({ pattern }) {
    const board = document.createElement('p');
    board.className = 'game-board';
    board.textContent = pattern.join('  ');
    this.root.append(board);
    const controls = this.controls();
    let position = 0;
    const buttons = shuffled(new Set(pattern)).map(symbol => this.button(symbol, () => {
      if (symbol !== pattern[position]) {
        position = 0;
        this.say('Prueba de nuevo desde el principio.');
        return;
      }
      position++;
      if (position === pattern.length) this.complete();
      else this.say(position + ' de ' + pattern.length);
    }, controls));
    const toggle = this.button('Ya lo memoricé', () => {
      board.hidden = !board.hidden;
      controls.hidden = !board.hidden;
      position = 0;
      buttons.forEach(button => { button.disabled = !board.hidden; });
      toggle.textContent = board.hidden ? 'Volver a mirar' : 'Ya lo memoricé';
      this.say(board.hidden ? 'Ahora repite la secuencia.' : '');
    });
    controls.hidden = true;
  }
}

export const games = {
  scratch: ScratchGame, choice: ChoiceGame, order: OrderGame, word: OrderGame,
  find: FindGame, memory: MemoryGame, pattern: PatternGame,
  letter: LetterGame, photo: PhotoGame, match: MatchGame,
};
