const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

let scriptPromise = null;

export const loadRazorpayCheckout = () => {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout can only load in a browser.'));
  }

  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }

  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${CHECKOUT_SCRIPT}"]`);

      if (existing) {
        existing.addEventListener('load', () => resolve(window.Razorpay));
        existing.addEventListener('error', () => reject(new Error('Unable to load Razorpay Checkout.')));
        return;
      }

      const script = document.createElement('script');
      script.src = CHECKOUT_SCRIPT;
      script.async = true;
      script.onload = () => {
        if (window.Razorpay) {
          resolve(window.Razorpay);
        } else {
          reject(new Error('Razorpay Checkout loaded without exposing the SDK.'));
        }
      };
      script.onerror = () => reject(new Error('Unable to load Razorpay Checkout. Check your network or CSP settings.'));
      document.body.appendChild(script);
    });
  }

  return scriptPromise;
};

export const getRazorpayKeyId = () => import.meta.env.VITE_RAZORPAY_KEY_ID || '';
