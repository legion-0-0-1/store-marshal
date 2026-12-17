// Your settings. After changing anything here, run: npm run build
export const config = {
  // The public address. Used for link previews and to tell search engines which address is the real one.
  // Change it here if you ever move to your own domain.
  site: 'https://store-marshal.legion-webdev.workers.dev',

  // Who made this. Shown in the footer, on the About page and in the "Need a developer?" offers.
  owner: {
    alias: 'Legion',
    name: 'Dilpreet Singh',
    role: 'web and Shopify developer',
    site: 'https://dilpreet-singh.vercel.app/',
    // The ending tells the contact form that someone came from here.
    contact: 'https://dilpreet-singh.vercel.app/contact?from=store-marshal',
  },

  // Optional. Adds an email address beside the contact link. Anyone can see it.
  contactEmail: '',

  // Ads stay off until client and a slot are filled in. They never appear in downloaded reports.
  adsense: {
    client: '', // ca-pub-0000000000000000
    slots: { home: '', report: '' },
  },
};
