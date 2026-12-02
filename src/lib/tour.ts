// The guided tour of AutoDash. It opens the three pages people use most (Home, To do, Dashboard) and shows the important parts
// of each, then points out where the other main things are in the menu. Each stop points at the item with data-tour="<target>"
// (menu links use their address, like "/todo"). Pure, so it is unit tested against the pages and the menu.

export type TourStop = {
  /** data-tour value of the thing to point at; null = a card in the middle of the screen. */ target: string | null;
  /** Open this page first (the tour waits for the page to load the part it points at). */ page?: string;
  title: string; body: string;
  /** The thing is in the side menu (opened first on a phone). */ inMenu?: boolean;
};

export const TOUR: TourStop[] = [
  { target: null, title: "Welcome to AutoDash", body: "This tour opens the pages you'll use most (Home, To do, Dashboard, Inventory and Deals) and then shows where everything else is. About 3 minutes. Use Next and Back, or the arrow keys." },

  // Home
  { page: "/home", target: "home-figures", title: "Home: start your day here", body: "Home opens every time you sign in. These numbers cover everything since 6 PM yesterday: how many people the AI talked to, the texts and emails it sent, and how many replies are waiting for you to check (in red)." },
  { page: "/home", target: "home-ai", title: "Who the AI talked to", body: "Every customer the AI texted or emailed, newest first. Click anyone to read the whole back and forth. Anyone with a reply waiting for you is at the top; Needs you shows only those." },
  { page: "/home", target: "home-appts", title: "Upcoming appointments", body: "Who's coming in today and later this week, with their phone, the car they want and their salesperson." },

  // To do
  { page: "/todo", target: "todo-first", title: "To do: who needs a person", body: "The customers who need someone from the team. Do first is people waiting on you and reminders that are due, then Today, then When you can. Click a name to open the customer. Done or Snooze hides an item; it comes back if the customer does something new." },

  // Dashboard
  { page: "/dashboard", target: "dash-stats", title: "Dashboard: the numbers", body: "New leads, credit applications, today's appointments and the AI's replies, since last night. Click any number to see the list behind it." },
  { page: "/dashboard", target: "dash-todo", title: "The top of your To do", body: "The first few people who need you, with a Call button. See all opens the full To do list." },
  { page: "/dashboard", target: "dash-overnight", title: "Since last night", body: "Every new lead and credit application that came in overnight, with where it came from and how to reach them." },

  // Inventory
  { page: "/inventory", target: "inv-lot", title: "Inventory: the cars on the lot", body: "Every car on your website, copied automatically. Search by make, model, year or VIN. On each car: Deposit marks it spoken for, so the AI stops offering it; Mark sold records the sale; Delete is for a car that isn't yours. The blue CARFAX tag opens that car's report, the same link the AI sends customers." },
  { page: "/inventory", target: "inv-sheet", title: "Keep the lot up to date", body: "Upload the inventory sheet PDF from CarsForSale. Prices and VINs update, and any car missing from the sheet comes off the lot (you then pick Sold or Remove)." },
  { page: "/inventory", target: "inv-sold", title: "Sold cars", body: "Cars that sold, with the price, date and buyer. A car that leaves your website moves here on its own. Add a past sale adds one by hand." },

  // Deals
  { page: "/deals", target: "deals-board", title: "Deals: where every deal stands", body: "Each card is a deal: the customer, the car, the lender and the salesperson. Drag a card to Working, Pending, Done deal or Dead deal as it moves along. Click a card to change it or add notes; + Add deal starts a new one." },
  { page: "/deals", target: "deals-filters", title: "Funded or not", body: "Westlake's funding emails mark done deals Funded, or On hold with the reason (like a compliance hold and who to call), by themselves. Use these buttons to see only the deals not funded yet, on hold, or funded, or search by name, car, VIN or app #." },
  { page: "/deals", target: "deals-views", title: "Board, List and Dashboard", body: "List shows the same deals as a table with the net check totals. Dashboard has the numbers: deals by stage, funding totals, deals per salesperson and everything on hold." },

  // Where everything else is
  { target: "group-texts", inMenu: true, title: "Texts", body: "Every text conversation with customers. The AI answers by itself. Anything it isn't sure about waits as a draft, so you can send it, change it or delete it." },
  { target: "/leads", inMenu: true, title: "Leads", body: "Every lead email in one list: Cars.com, CarGurus, Edmunds, Carfax, Autotrader, OfferUp and more." },
  { target: "/customers", inMenu: true, title: "Customers", body: "Each customer's full page: their texts and emails, the car they want, their salesperson, notes and status." },
  { target: "/appointments", inMenu: true, title: "Appointments", body: "Customer visits for the whole team. Visits the AI books show up here, and the team gets a text." },
  { target: "group-more", inMenu: true, title: "Teach the AI", body: "Under Other: Train your AI (how it talks and what to say) and Dealership info (hours, address, holidays, links). The AI follows changes right away." },
  { target: "search", title: "Find a customer", body: "Search anyone by name, phone, email or car. Press Ctrl and K together to open it from anywhere." },
  { page: "/home", target: "tour", title: "That's it", body: "Start each day on Home, then work through To do. To see this again, click Tour at the top, or your initial and then Take the tour." },
];

export const TOUR_DONE_KEY = "autodash:tour-done";
/** Fired on window to start the tour from anywhere (the account menu, the Home page). */
export const TOUR_EVENT = "autodash:tour";
