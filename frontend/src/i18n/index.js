import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

const resources = {
  en: {
    translation: {
      common: {
        appName: "SPS",
        appFullName: "SPS Accounts",
        managementSystem: "Management System",
        operatorPanel: "Operator Panel",
        english: "English",
        hindi: "हिंदी",
        switchLanguage: "Switch language",
        logout: "Logout",
        login: "Login",
        loading: "Loading...",
        openMenu: "Open menu",
        closeMenu: "Close menu",
        admin: "Admin",
        operator: "Operator",
        user: "User",
        manager: "Manager",
        viewDashboard: "View Dashboard",
      },
      nav: {
        dashboard: "Dashboard",
        financial: "Financial",
        students: "Students",
        feeStructure: "Fee Structure",
        feeCollection: "Fee Collection",
        feeSheet: "Fee Sheet",
        expenses: "Expenses",
        expenseReports: "Expense Reports",
        salary: "Salary",
        books: "Books",
        events: "Events",
        messages: "Messages",
        pendingOperators: "Pending Operators",
        feePaymentReviews: "Fee Payment Reviews",
      },
      navbar: {
        title: "Dashboard",
        subtitle: "School Financial Overview",
      },
      dashboard: {
        title: "Dashboard",
        subtitle: "School financial overview",
        loading: "Loading dashboard...",
        totalStudents: "Total Students",
        financial: "Financial",
        viewDashboard: "View Dashboard",
        feePaymentsAwaitingApproval: "Fee Payments Awaiting Approval",
        noPaymentsWaiting: "No fee payments are waiting for review.",
        paymentsWaitingForVerification:
          "Operator-recorded payments are waiting for admin verification.",
        reviewPayments: "Review Payments",
        operatorTitle: "Operator Dashboard",
        operatorSubtitle:
          "Welcome to the Operator Panel. Manage students, payments, and activities.",
        collectedThisMonth: "Collected This Month",
        studentsWithDues: "Students With Dues",
        latePaymentsRecorded: "Late Payments Recorded",
        yourPaymentsAwaitingApproval: "Your Payments Awaiting Approval",
        noOperatorPaymentsWaiting:
          "You have no payments waiting for admin approval.",
        operatorPaymentsWaiting:
          "These payments were recorded by you and are waiting for admin verification.",
        paymentsRemainPending:
          "Payments remain pending until an admin approves them.",
        quickActions: "Quick Actions",
        viewStudents: "View Students",
        manageEvents: "Manage Events",
        viewExpenses: "View Expenses",
        financialOverview: "Financial Overview",
      },
      auth: {
        schoolName: "Shourya Public School",
        portalTitle: "School Accounts",
        welcomeBack: "Welcome back",
        signInLede: "Sign in with your school-issued username to continue.",
        username: "Username",
        usernamePlaceholder: "e.g. shourya.admin",
        password: "Password",
        passwordPlaceholder: "Enter your password",
        forgotPassword: "Forgot password?",
        signIn: "Sign in",
        signingIn: "Signing in…",
        newOperator: "New operator?",
        signUp: "Sign up",
      },
    },
  },
  hi: {
    translation: {
      common: {
        appName: "एसपीएस",
        appFullName: "एसपीएस अकाउंट्स",
        managementSystem: "मैनेजमेंट सिस्टम",
        operatorPanel: "ऑपरेटर पैनल",
        english: "English",
        hindi: "हिंदी",
        switchLanguage: "लैंग्वेज बदलें",
        logout: "लॉगआउट",
        login: "लॉगिन",
        loading: "लोड हो रहा है...",
        openMenu: "मेनू खोलें",
        closeMenu: "मेनू बंद करें",
        admin: "एडमिन",
        operator: "ऑपरेटर",
        user: "यूज़र",
        manager: "मैनेजर",
        viewDashboard: "डैशबोर्ड देखें",
      },
      nav: {
        dashboard: "डैशबोर्ड",
        financial: "फाइनेंशियल",
        students: "स्टूडेंट्स",
        feeStructure: "फी स्ट्रक्चर",
        feeCollection: "फी कलेक्शन",
        feeSheet: "फी शीट",
        expenses: "एक्सपेंसेस",
        expenseReports: "एक्सपेंस रिपोर्ट्स",
        salary: "सैलरी",
        books: "बुक्स",
        events: "इवेंट्स",
        messages: "मैसेजेस",
        pendingOperators: "पेंडिंग ऑपरेटर्स",
        feePaymentReviews: "फी पेमेंट रिव्यूज़",
      },
      navbar: {
        title: "डैशबोर्ड",
        subtitle: "स्कूल फाइनेंशियल ओवरव्यू",
      },
      dashboard: {
        title: "डैशबोर्ड",
        subtitle: "स्कूल फाइनेंशियल ओवरव्यू",
        loading: "डैशबोर्ड लोड हो रहा है...",
        totalStudents: "टोटल स्टूडेंट्स",
        financial: "फाइनेंशियल",
        viewDashboard: "डैशबोर्ड देखें",
        feePaymentsAwaitingApproval: "अप्रूवल के लिए पेंडिंग फी पेमेंट्स",
        noPaymentsWaiting: "कोई भी फी पेमेंट रिव्यू के लिए पेंडिंग नहीं है।",
        paymentsWaitingForVerification:
          "ऑपरेटर के रिकॉर्ड किए गए पेमेंट्स एडमिन वेरिफिकेशन के लिए वेट कर रहे हैं।",
        reviewPayments: "पेमेंट्स रिव्यू करें",
        operatorTitle: "ऑपरेटर डैशबोर्ड",
        operatorSubtitle:
          "ऑपरेटर पैनल में वेलकम है। स्टूडेंट्स, पेमेंट्स और एक्टिविटीज़ मैनेज करें।",
        collectedThisMonth: "इस मंथ का कलेक्शन",
        studentsWithDues: "ड्यूज़ वाले स्टूडेंट्स",
        latePaymentsRecorded: "लेट पेमेंट्स रिकॉर्डेड",
        yourPaymentsAwaitingApproval: "आपके पेंडिंग पेमेंट्स (अप्रूवल बाकी)",
        noOperatorPaymentsWaiting:
          "आपका कोई भी पेमेंट एडमिन अप्रूवल के लिए वेट नहीं कर रहा है।",
        operatorPaymentsWaiting:
          "ये पेमेंट्स आपने रिकॉर्ड किए हैं और एडमिन वेरिफिकेशन के लिए वेट कर रहे हैं।",
        paymentsRemainPending:
          "एडमिन के अप्रूव करने तक पेमेंट्स पेंडिंग रहते हैं।",
        quickActions: "क्विक एक्शंस",
        viewStudents: "स्टूडेंट्स देखें",
        manageEvents: "इवेंट्स मैनेज करें",
        viewExpenses: "एक्सपेंसेस देखें",
        financialOverview: "फाइनेंशियल ओवरव्यू",
      },
      auth: {
        schoolName: "शौर्य पब्लिक स्कूल",
        portalTitle: "स्कूल अकाउंट्स",
        welcomeBack: "वेलकम बैक",
        signInLede: "आगे बढ़ने के लिए अपने स्कूल के यूज़रनेम से साइन इन करें।",
        username: "यूज़रनेम",
        usernamePlaceholder: "जैसे shourya.admin",
        password: "पासवर्ड",
        passwordPlaceholder: "अपना पासवर्ड डालें",
        forgotPassword: "पासवर्ड भूल गए?",
        signIn: "साइन इन",
        signingIn: "साइन इन हो रहा है…",
        newOperator: "नए ऑपरेटर हैं?",
        signUp: "साइन अप करें",
      },
    },
  },
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: "en",
    supportedLngs: ["en", "hi"],
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: "appLanguage",
      caches: ["localStorage"],
    },
  });

export default i18n;
