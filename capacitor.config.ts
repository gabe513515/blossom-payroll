const config = {
  appId: "com.blossompayroll.app",
  appName: "Blossom Payroll",
  webDir: "out",
  server: {
    url: process.env.CAPACITOR_SERVER_URL || "https://blossompayroll.com",
    cleartext: false,
  },
  ios: {
    contentInset: "automatic",
  },
};

export default config;
