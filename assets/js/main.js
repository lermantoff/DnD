// Mobile menu
document.querySelector('.toggle')?.addEventListener('click', () => {
  document.querySelector('.header nav')?.classList.toggle('open');
});

// Scroll reveal
const reveals = document.querySelectorAll('.reveal');
const header = document.querySelector('.header');

window.addEventListener('scroll', () => {
  // Header shadow
  if (window.scrollY > 50) {
    header?.classList.add('scrolled');
  } else {
    header?.classList.remove('scrolled');
  }

  // Reveal elements
  reveals.forEach(reveal => {
    const rect = reveal.getBoundingClientRect();
    if (rect.top < window.innerHeight - 100) {
      reveal.classList.add('active');
    }
  });
});

// Form submit
document.querySelector('form')?.addEventListener('submit', e => {
  e.preventDefault();
  alert('Форма пока демонстрационная. Подключите отправку перед запуском.');
});