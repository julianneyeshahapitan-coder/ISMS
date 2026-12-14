export interface Faq {
  id: string;
  category: string;
  question: string;
  answer: string;
  keywords: string[];
}

// Edit these answers as ISMS grows. The Help Center and the chatbot both read this list.
export const FAQS: Faq[] = [
  {
    id: "about",
    category: "About",
    question: "What is ISMS?",
    answer:
      "ISMS is the Isulan Student Marketplace and Second-Hand Hub, a place for students in Isulan to buy and sell school supplies, gadgets, and second-hand materials.",
    keywords: ["what is isms", "about isms", "isms"],
  },
  {
    id: "create-account",
    category: "Account",
    question: "How do I create an account?",
    answer:
      "Tap Create an account on the login page and fill in your full name, email, school or campus, student ID number, and a password. An admin checks your details, and you can log in once your account is approved.",
    keywords: ["sign up", "signup", "register", "create account", "create an account", "new account"],
  },
  {
    id: "cannot-login",
    category: "Account",
    question: "Why can't I log in yet?",
    answer:
      "New accounts must be approved by an admin first. If your registration was rejected, the reason is shown when you try to log in. Suspended or banned accounts cannot log in. Contact the ISMS admin team if you think this is a mistake.",
    keywords: ["can't log in", "cannot log in", "cant login", "cant log in", "login", "log in", "pending", "approved", "approval", "rejected"],
  },
  {
    id: "change-profile",
    category: "Account",
    question: "How do I change my name, school, or password?",
    answer:
      "Tap the gear icon at the top right to open Settings. You can update your name, school, student ID, and password there. Your email address cannot be changed.",
    keywords: ["change password", "password", "change name", "edit profile", "profile", "settings", "update my"],
  },
  {
    id: "forgot-password",
    category: "Account",
    question: "I forgot my password. What do I do?",
    answer:
      "Password reset by email is not available yet. Please ask the ISMS admin team to help you.",
    keywords: ["forgot", "reset password", "forgot password"],
  },
  {
    id: "payment",
    category: "Orders & payment",
    question: "How do I pay for an order?",
    answer:
      "ISMS uses cash only. You pay the seller in cash when you meet up or when the item is delivered. There are no online payments.",
    keywords: ["pay", "payment", "gcash", "cash", "cod", "credit card"],
  },
  {
    id: "receive-item",
    category: "Orders & payment",
    question: "How do I receive my item?",
    answer:
      "You can meet up with the seller, for example at a public spot on campus, or have the seller deliver it to you. A seller who hires a driver arranges the delivery themselves. Agree on the place and time with the seller.",
    keywords: ["receive", "meet up", "meet-up", "meetup", "delivery", "deliver", "pickup", "pick up", "driver"],
  },
  {
    id: "track-order",
    category: "Orders & payment",
    question: "How do I track my order?",
    answer:
      "Go to Account, then My Orders. Orders move through Placed, Accepted, To Receive, and Completed. Ordering and order tracking are still being rolled out, so you may not see orders yet.",
    keywords: ["track", "order", "orders", "order status", "where is my"],
  },
  {
    id: "open-store",
    category: "Selling",
    question: "How do I open a store?",
    answer:
      "Go to Account, then Start Selling. Store applications are still being rolled out, so this may not be open yet.",
    keywords: ["open a store", "open store", "start selling", "sell", "seller", "my store"],
  },
  {
    id: "vouchers",
    category: "Vouchers",
    question: "How do vouchers work?",
    answer:
      "Go to Account, then Vouchers, enter a voucher code, and tap Claim. Each voucher has a minimum spend and an expiry date, and can be claimed once per account. Vouchers will be applied at checkout once ordering is available.",
    keywords: ["voucher", "vouchers", "discount", "promo", "coupon"],
  },
  {
    id: "report-problem",
    category: "Support & safety",
    question: "How do I report a problem with a seller or an order?",
    answer:
      "Go to Account, then Message an admin. Describe what happened and an admin will reply there.",
    keywords: ["report", "scam", "problem", "complain", "complaint", "fraud", "fake", "admin"],
  },
  {
    id: "safety",
    category: "Support & safety",
    question: "What are the safety tips for meet-ups?",
    answer:
      "Meet in a public place on campus, check the item before paying, bring a friend if you can, and never share your password with anyone.",
    keywords: ["safe", "safety", "tips", "careful"],
  },
  {
    id: "rate",
    category: "Support & safety",
    question: "How do I rate ISMS?",
    answer:
      "Go to Account, then Rate ISMS. Choose 1 to 5 stars and add an optional comment. You can update your rating later.",
    keywords: ["rate", "rating", "feedback", "review"],
  },
];