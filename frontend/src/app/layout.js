import './globals.css';

export const metadata = {
  title: 'GrowEasy AI-Powered CSV Importer',
  description: 'Intelligently map, extract, and clean CRM leads from any CSV format using Gemini AI.',
};

export default function RootLayout({ children }) {
  const themeScript = `
    (function() {
      try {
        const savedTheme = localStorage.getItem('theme') || 'dark';
        document.documentElement.setAttribute('data-theme', savedTheme);
      } catch (e) {
        document.documentElement.setAttribute('data-theme', 'dark');
      }
    })();
  `;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
