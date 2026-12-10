import { useEffect, useRef } from 'react';
import { RECAPTCHA_SITE_KEY } from '../biz/config';

declare global {
    interface Window {
        grecaptcha?: {
            ready: (callback: () => void) => void;
            render: (
                container: HTMLElement,
                parameters: {
                    sitekey: string;
                    callback: (token: string) => void;
                    'expired-callback': () => void;
                    'error-callback': () => void;
                }
            ) => number;
            reset: (widgetId?: number) => void;
        };
    }
}

interface ReCaptchaProps {
    onChange: (token: string | null) => void;
    resetTrigger?: number;
}

const SCRIPT_ID = 'google-recaptcha-script';

function loadRecaptchaScript(): Promise<void> {
    return new Promise((resolve, reject) => {
        if (window.grecaptcha) {
            resolve();
            return;
        }

        const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
        if (existing) {
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('No se pudo cargar reCAPTCHA')), { once: true });
            return;
        }

        const script = document.createElement('script');
        script.id = SCRIPT_ID;
        script.src = 'https://www.google.com/recaptcha/api.js?render=explicit&hl=es';
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('No se pudo cargar reCAPTCHA'));
        document.head.appendChild(script);
    });
}

export default function ReCaptcha({ onChange, resetTrigger = 0 }: ReCaptchaProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const widgetIdRef = useRef<number | null>(null);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    useEffect(() => {
        let cancelled = false;
        const container = containerRef.current;
        if (!container || !RECAPTCHA_SITE_KEY) return;

        const widgetHost = document.createElement('div');
        container.appendChild(widgetHost);

        loadRecaptchaScript()
            .then(() => {
                if (cancelled || !window.grecaptcha) return;
                window.grecaptcha.ready(() => {
                    if (cancelled || !window.grecaptcha) return;
                    widgetIdRef.current = window.grecaptcha.render(widgetHost, {
                        sitekey: RECAPTCHA_SITE_KEY,
                        callback: (token: string) => onChangeRef.current(token),
                        'expired-callback': () => onChangeRef.current(null),
                        'error-callback': () => onChangeRef.current(null),
                    });
                });
            })
            .catch(() => {
                if (!cancelled) onChangeRef.current(null);
            });

        return () => {
            cancelled = true;
            widgetIdRef.current = null;
            widgetHost.remove();
        };
    }, []);

    useEffect(() => {
        if (resetTrigger > 0 && widgetIdRef.current !== null) {
            window.grecaptcha?.reset(widgetIdRef.current);
        }
    }, [resetTrigger]);

    return <div ref={containerRef} className="flex justify-center" />;
}