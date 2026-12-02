// The guided tour of AutoDash: one stop per part of the app, in the order of the menu. Each stop points at the item with
// data-tour="<target>" (menu links use their address, like "/todo"). Pure, so it is unit tested against the menu.

export type TourStop = {
  /** data-tour value of the thing to point at; null = a card in the middle of the screen. */ target: string | null;
  title: string; body: string;
  /** The thing is in the side menu (opened first on a phone). */ inMenu?: boolean;
};

export const TOUR: TourStop[] = [
  { target: null, title: "Welcome to AutoDash", body: "This quick tour shows where everything is and what each part does. It takes about 2 minutes. Use Next and Back, or the arrow keys on your keyboard." },
  { target: "/home", inMenu: true, title: "Home: what's happening today", body: "The first page after you sign in. Everything the AI did since 6 PM yesterday (texts and emails, grouped by customer), and the appointments coming up." },
  { target: "/dashboard", inMenu: true, title: "Dashboard", body: "The dealership's main numbers at a glance, so you can see how things are going." },
  { target: "/todo", inMenu: true, title: "To do", body: "What needs a person right now: who to call, who wrote back, and texts the AI is holding for you to check. The red number is how many are waiting. Done or Snooze hides an item." },
  { target: "/inventory", inMenu: true, title: "Inventory", body: "Every car on your website, read automatically. Mark a car Sold or Deposit taken here and the AI stops offering it. The blue CARFAX tag opens that car's report." },
  { target: "group-texts", inMenu: true, title: "Texts", body: "Every text conversation with customers. The AI answers by itself. Anything it isn't sure about waits as a draft, so you can send it, change it or delete it. History shows everything that was sent." },
  { target: "group-emails", inMenu: true, title: "Emails", body: "The AI's email replies to new leads, your Inbox (lead emails only) and the credit applications that came in." },
  { target: "/leads", inMenu: true, title: "Leads", body: "Every lead email in one list: Cars.com, CarGurus, Edmunds, Carfax, Autotrader, OfferUp and more." },
  { target: "/contacts", inMenu: true, title: "Contacts", body: "Everyone who has reached out, one person per row. Green means they bought. Red means they're waiting on a sales rep." },
  { target: "/customers", inMenu: true, title: "Customers", body: "Each customer's full page: their texts and emails, the car they want, their salesperson, notes and status." },
  { target: "/follow-ups", inMenu: true, title: "Follow-ups", body: "What's scheduled and what already happened: check-in texts after a sale, and follow-ups your team set." },
  { target: "/deals", inMenu: true, title: "Deals", body: "Every deal and where it stands: Working, Pending, Done deal or Dead deal. Drag a deal between columns. Westlake's funding emails mark deals Funded or On hold by themselves. The red number means funding is on hold." },
  { target: "/sales", inMenu: true, title: "Sales", body: "Record a sale here. The car comes off the lot and the AI sends the buyer a thank-you and check-in texts later." },
  { target: "/appointments", inMenu: true, title: "Appointments", body: "Customer visits for the whole team. Appointments the AI books show up here, and the team gets a text." },
  { target: "/analytics", inMenu: true, title: "Analytics", body: "Where customers come from and what happens next: leads per day, the best sources, cars sold per month and what sells." },
  { target: "group-more", inMenu: true, title: "Other: teach the AI", body: "Train your AI (how it talks and what to say), Dealership info (hours, address, special days, links), text and email settings, phone numbers and automations. Change these and the AI follows right away." },
  { target: "create", title: "Create", body: "The quick way to start something from any page: a new deal, a sale, or an appointment." },
  { target: "search", title: "Find a customer", body: "Search anyone by name, phone, email or car. Press Ctrl and K together to open it from anywhere." },
  { target: "account", title: "Your account", body: "Your settings and Sign out. You can start this tour again from here anytime." },
  { target: null, title: "That's the tour", body: "Start each day on Home, then work through To do. If something looks off, the AI's drafts are always waiting for a person before anything risky goes out." },
];

export const TOUR_DONE_KEY = "autodash:tour-done";
/** Fired on window to start the tour from anywhere (the account menu, the Home page). */
export const TOUR_EVENT = "autodash:tour";
