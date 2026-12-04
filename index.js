/* Navegación accesible, animaciones discretas y herramientas del ranking. */
(() => {
  const menu = document.getElementById('menu');
  const menuButton = document.getElementById('icon');
  const overlay = document.getElementById('overlay');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const setMenuState = (isOpen) => {
    if (!menu || !menuButton || !overlay) return;
    menu.classList.toggle('active', isOpen);
    overlay.classList.toggle('active', isOpen);
    menuButton.setAttribute('aria-expanded', String(isOpen));
    menuButton.setAttribute('aria-label', isOpen ? 'Cerrar menú' : 'Abrir menú');
    const icon = menuButton.querySelector('span');
    if (icon) icon.textContent = isOpen ? '✕' : '☰';
    document.body.classList.toggle('menu-open', isOpen);
  };

  menuButton?.addEventListener('click', () => {
    setMenuState(menuButton.getAttribute('aria-expanded') !== 'true');
  });
  overlay?.addEventListener('click', () => setMenuState(false));
  menu?.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenuState(false)));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMenuState(false);
  });

  // Fade-ins only reveal content; they never hide it again after scrolling away.
  const animated = document.querySelectorAll('.fade-in');
  if (reducedMotion || !('IntersectionObserver' in window)) {
    animated.forEach((element) => element.classList.add('visible'));
  } else {
    document.documentElement.classList.add('js-ready');
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          currentObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    animated.forEach((element) => observer.observe(element));
  }

  // Quick athlete filter on the ranking page.
  const search = document.getElementById('athlete-search');
  const count = document.getElementById('ranking-count');
  const athleteCards = Array.from(document.querySelectorAll('#top .container-tops .top-1'));
  if (search && count && athleteCards.length) {
    const updateRanking = () => {
      const query = search.value.trim().toLocaleLowerCase('es');
      let visible = 0;
      athleteCards.forEach((card) => {
        const name = card.querySelector('h2')?.textContent?.toLocaleLowerCase('es') || '';
        const matches = name.includes(query);
        card.hidden = !matches;
        if (matches) visible += 1;
      });
      count.textContent = query
        ? `${visible} ${visible === 1 ? 'atleta encontrado' : 'atletas encontrados'}`
        : `${athleteCards.length} atletas en el ranking`;
    };
    search.addEventListener('input', updateRanking);
  }

  // Keep footer dates accurate without requiring manual edits each January.
  document.querySelectorAll('.current-year').forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });

  // Reusable WhatsApp shortcut. The number is already published on the club website.
  if (!document.querySelector('.whatsapp-float')) {
    const shortcut = document.createElement('a');
    shortcut.className = 'whatsapp-float';
    shortcut.href = 'https://wa.me/50378683237?text=Hola%2C%20quiero%20informaci%C3%B3n%20sobre%20el%20club';
    shortcut.target = '_blank';
    shortcut.rel = 'noopener noreferrer';
    shortcut.setAttribute('aria-label', 'Consultar por WhatsApp');
    shortcut.innerHTML = '<i class="ri-whatsapp-line" aria-hidden="true"></i><span>WhatsApp</span>';
    document.body.appendChild(shortcut);
  }
})();
