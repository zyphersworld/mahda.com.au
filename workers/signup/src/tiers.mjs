// What each subscription tier includes. Keep in step with the business plan's pricing table.

export const TIERS = {
  community: {
    label: 'Community',
    pages: ['home', 'privacy', 'accessibility'],
    contactForm: false,
    news: false,
    events: true,
    hours: false,
  },
  business: {
    label: 'Business',
    pages: ['home', 'about', 'services', 'contact', 'contact-thanks', 'contact-error', 'privacy', 'accessibility'],
    contactForm: true,
    news: false,
    events: false,
    hours: false,
  },
  'business-plus': {
    label: 'Business Plus',
    pages: ['home', 'about', 'services', 'events', 'news', 'contact', 'contact-thanks', 'contact-error', 'privacy', 'accessibility'],
    contactForm: true,
    news: true,
    events: true,
    hours: true,
  },
};

export const PAGE_PATHS = {
  home: '',
  about: 'about',
  services: 'services',
  events: 'events',
  news: 'news',
  contact: 'contact',
  'contact-thanks': 'contact/thanks',
  'contact-error': 'contact/error',
  privacy: 'privacy',
  accessibility: 'accessibility',
};

export const NAV_LABELS = {
  home: 'Home',
  about: 'About',
  services: 'Services',
  events: 'Events',
  news: 'News',
  contact: 'Contact',
};
