// Camada de destaque: uma cópia espelhada do texto, atrás do textarea, com <mark> nos trechos de interesse.
// O texto da cópia é transparente; só o fundo colorido dos <mark> aparece através do textarea.
import { findEntities } from './extract.js';

const MAX_CHARS = 300000; // acima disso o destaque é desligado para não pesar

const STYLE_PROPS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
  'paddingTop',
  'paddingLeft',
  'textIndent',
  'textTransform'
];

// deps: { editors: [textarea], getTypes(): [ids] }
export function initHighlight(deps) {
  const layers = new Map(); // textarea -> { layer, finds }
  let queued = false;

  deps.editors.forEach((ed) => {
    const layer = document.createElement('div');
    layer.className = 'hl';
    layer.setAttribute('aria-hidden', 'true');
    ed.parentElement.prepend(layer);
    layers.set(ed, { layer, finds: null });
    ed.addEventListener('scroll', () => {
      layer.scrollTop = ed.scrollTop;
      layer.scrollLeft = ed.scrollLeft;
    });
    new ResizeObserver(() => schedule()).observe(ed);
  });

  // Mesma tipografia, mesmos espaços e mesma largura útil do textarea (descontando a barra de rolagem)
  function syncStyle(ed, layer) {
    const cs = getComputedStyle(ed);
    STYLE_PROPS.forEach((k) => {
      layer.style[k] = cs[k];
    });
    const scrollbar = ed.offsetWidth - ed.clientWidth;
    layer.style.paddingRight = `${parseFloat(cs.paddingRight) + scrollbar}px`;
    layer.style.paddingBottom = cs.paddingBottom;
  }

  function entityClass(e) {
    return `hl-x hl-${e.type}`;
  }

  function draw(ed) {
    const { layer, finds } = layers.get(ed);
    const text = ed.value;
    const types = deps.getTypes();
    const hasFinds = finds && finds.matches.length;
    if ((!types.length && !hasFinds) || text.length > MAX_CHARS) {
      layer.replaceChildren();
      return;
    }
    syncStyle(ed, layer);

    const ents = types.length ? findEntities(text, types) : [];
    const fm = hasFinds ? finds.matches : [];

    // Pontos de corte de todas as faixas (entidades e resultados de busca não se sobrepõem entre si)
    const cuts = new Set([0, text.length]);
    ents.forEach((e) => {
      cuts.add(e.start);
      cuts.add(e.end);
    });
    fm.forEach((m) => {
      cuts.add(m.start);
      cuts.add(m.end);
    });
    const points = [...cuts].sort((a, b) => a - b);

    const frag = document.createDocumentFragment();
    let ei = 0;
    let fi = 0;
    for (let k = 0; k < points.length - 1; k++) {
      const a = points[k];
      const b = points[k + 1];
      if (a === b) continue;
      while (ei < ents.length && ents[ei].end <= a) ei++;
      while (fi < fm.length && fm[fi].end <= a) fi++;
      const ent = ents[ei] && ents[ei].start <= a ? ents[ei] : null;
      const hit = fm[fi] && fm[fi].start <= a ? fi : -1;

      const chunk = text.slice(a, b);
      if (!ent && hit === -1) {
        frag.append(chunk);
        continue;
      }
      const mark = document.createElement('mark');
      mark.className = [
        ent ? entityClass(ent) : '',
        hit !== -1 ? `hl-find${hit === finds.current ? ' hl-current' : ''}` : ''
      ]
        .join(' ')
        .trim();
      mark.textContent = chunk;
      frag.append(mark);
    }
    frag.append('​'); // mantém a última linha vazia, como no textarea
    layer.replaceChildren(frag);
    layer.scrollTop = ed.scrollTop;
  }

  function flush() {
    queued = false;
    layers.forEach((_, ed) => draw(ed));
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(flush);
  }

  deps.editors.forEach((ed) => ed.addEventListener('input', schedule));

  return {
    refresh: schedule,
    // Resultados da busca: matches = [{start,end}], current = índice destacado (ou -1). null/[] limpa.
    setFind(ed, matches, current = -1) {
      layers.get(ed).finds = matches && matches.length ? { matches, current } : null;
      schedule();
    }
  };
}
