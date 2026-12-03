// The guided tour of AutoDash. It opens the three pages people use most (Home, To do, Dashboard) and shows the important parts
// of each, then points out where the other main things are in the menu. Each stop points at the item with data-tour="<target>"
// (menu links use their address, like "/pipeline"). Pure, so it is unit tested against the pages and the menu.

export type TourStop = {
  /** data-tour value of the thing to point at; null = a card in the middle of the screen. */ target: string | null;
  /** Open this page first (the tour waits for the page to load the part it points at). */ page?: string;
  title: string; body: string;
  /** The thing is in the side menu (opened first on a phone). */ inMenu?: boolean;
};

export const TOUR: TourStop[] = [
  { target: null, title: "Welcome to AutoDash", body: "This tour opens the pages you'll use most (Home, Dashboard, Customer Board and Inventory) and then shows where everything else is. About 3 minutes. Use Next and Back, or the arrow keys." },

  // Home
  { page: "/home", target: "home-figures", title: "Home: start your day here", body: "Home opens every time you sign in. These numbers cover everything since 6 PM yesterday: how many people the AI talked to, the texts and emails it sent, and how many replies are waiting for you to check (in red)." },
  { page: "/home", target: "home-ai", title: "Who the AI talked to", body: "Every customer the AI texted or emailed, newest first. Click anyone to read the whole back and forth. Anyone with a reply waiting for you is at the top; Needs you shows only those." },
  { page: "/home", target: "home-appts", title: "Upcoming appointments", body: "Who's coming in today and later this week, with their phone, the car they want and their salesperson." },

  // Dashboard
  { page: "/dashboard", target: "dash-stats", title: "Dashboard: the numbers", body: "New leads, credit applications, today's appointments and the AI's replies, since last night. Click any number to see the list behind it." },
  { page: "/dashboard", target: "dash-todo", title: "Who to reach out to", body: "The first few customers waiting on someone (urgent first), with a Call button. Customer Board opens the whole board." },
  { page: "/dashboard", target: "dash-overnight", title: "Since last night", body: "Every new lead and credit application that came in overnight, with where it came from and how to reach them." },

  // Pipeline
  { page: "/pipeline", target: "pipe-counts", title: "Customer Board: every customer, start to finish", body: "Every new customer lands here by themselves. These are the counts for each column: new, to follow up, urgent follow-ups, appointments, purchased and dead deals. Red means someone has waited too long." },
  { page: "/pipeline", target: "pipe-board", title: "Move customers along", body: "Drag a customer to another column and say why (one click, or type it). A dead deal always needs a reason. After you call or text someone, click Followed up and say what happened. The AI moves customers too, like a visit it booked, and always says why." },
  { page: "/pipeline", target: "pipe-range", title: "Pick a time range", body: "Everything, the last 30 days, the last 7 days or the last 24 hours. The board shows the customers who came in during that time." },
  { page: "/pipeline", target: "pipe-views", title: "Who did what", body: "Dashboard shows who followed up with whom (the AI too), how many bought, why deals died, and a list of everything that happened. Pick one person to see only their work." },

  // Inventory
  { page: "/inventory", target: "inv-lot", title: "Inventory: the cars on the lot", body: "Every car on your website, copied automatically. Search by make, model, year or VIN. On each car: Deposit marks it spoken for, so the AI stops offering it; Mark sold records the sale; Delete is for a car that isn't yours. The blue CARFAX tag opens that car's report." },
  { page: "/inventory", target: "inv-sheet", title: "Keep the lot up to date", body: "Upload the inventory sheet PDF from CarsForSale. Prices and VINs update, and any car missing from the sheet comes off the lot (you then pick Sold or Remove)." },
  { page: "/inventory", target: "inv-sold", title: "Sold cars", body: "Cars that sold, with the price, date and buyer. A car that leaves your website moves here on its own. Add a past sale adds one by hand." },

  // Where everything else is
  { target: "/appointments", inMenu: true, title: "Appointments", body: "Customer visits for the whole team. Visits the AI books show up here, and the team gets a text." },
  { target: "group-texts", inMenu: true, title: "All Texts", body: "Every text conversation with customers. The AI answers by itself. Anything it isn't sure about waits as a draft, so you can send it, change it or delete it." },
  { target: "group-emails", inMenu: true, title: "All Emails", body: "The AI's email replies to leads, your Inbox (lead emails only) and the credit applications that came in." },
  { target: "/leads", inMenu: true, title: "All Leads", body: "Every lead email in one list: Cars.com, CarGurus, Edmunds, Carfax, Autotrader, OfferUp and more." },
  { target: "/contacts", inMenu: true, title: "Contacts", body: "Everyone who has reached out, one person per row. Click anyone to open their page with all their texts and emails." },
  { target: "/follow-ups", inMenu: true, title: "AI Follow-Ups", body: "What is scheduled and what already happened: the check-in texts the AI sends after a sale, and follow-ups your team set." },
  { target: "group-more", inMenu: true, title: "Teach the AI", body: "Under Other: Train your AI (how it talks and what to say) and Dealership info (hours, address, holidays, links). The AI follows changes right away." },
  { target: "search", title: "Find a customer", body: "Search anyone by name, phone, email or car. Press Ctrl and K together to open it from anywhere." },
  { page: "/home", target: "tour", title: "That's it", body: "Start each day on Home, then work the Customer Board: urgent first, then follow-ups. To see this again, click Tour at the top, or your initial and then Take the tour." },
];

export const TOUR_DONE_KEY = "autodash:tour-done";
/** Fired on window to start the tour from anywhere (the account menu, the Home page). */
export const TOUR_EVENT = "autodash:tour";
