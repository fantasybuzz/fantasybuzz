import React, { useState } from 'react';

const FAQS = [
  {
    q: "Come funziona l'asta del Fantacalcio su Smart TV e smartphone?",
    a: "Apri FantasyBuzz sulla Smart TV (o sul PC collegato alla TV) e avvia una nuova lega. I tuoi amici inquadrano il QR Code o inseriscono il codice stanza dallo smartphone e ottengono subito il Buzzer live per rilanciare in tempo reale."
  },
  {
    q: "Serve registrarsi o scaricare un'app dallo store?",
    a: "No, FantasyBuzz è una web app 100% gratuita e senza registrazione. Funziona direttamente dal browser di qualsiasi smartphone (iOS e Android), PC o Smart TV."
  },
  {
    q: "Si può usare FantasyBuzz anche per l'asta a distanza?",
    a: "Sì! Funziona sia dal vivo sul divano con la regia sulla TV, sia a distanza condividendo il codice stanza su WhatsApp o Discord: tutti vedono offerte, timer e rose aggiornati istantaneamente."
  },
  {
    q: "Cos'è il Buzzer live con Blitz Anti-Gong?",
    a: "È il pulsante sullo smartphone per rilanciare con audio e sfottò in tempo reale. Il Blitz Anti-Gong ti permette di piazzare il rilancio decisivo all'ultimo secondo prima che scada il timer."
  },
  {
    q: "Come gestisco il budget e le rose durante l'asta?",
    a: "FantasyBuzz calcola automaticamente il budget residuo e l'offerta massima consentita (Max Bid) per ogni fantallenatore, così nessuno rischia di rimanere senza crediti per completare la rosa."
  },
  {
    q: "Posso salvare le leghe e riprendere l'asta in un secondo momento?",
    a: "Sì, le tue stanze vengono salvate automaticamente: ti basta rientrare con il codice stanza per ritrovare rose, crediti residui e listone aggiornato."
  }
];

export const HomeExtras: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      aria-label="Domande frequenti su FantasyBuzz"
      className="w-full max-w-4xl mx-auto mt-10 mb-6 px-4 text-left"
    >
      <div className="rounded-2xl border border-amber-400/25 bg-slate-950/70 backdrop-blur-md p-5 sm:p-7 shadow-xl">
        <div className="text-center mb-6">
          <span className="inline-block text-xs font-bold tracking-widest uppercase text-amber-400 mb-1">
            Guida Rapida & FAQ
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
            Tutto sull&apos;Asta Fantacalcio Live con FantasyBuzz
          </h2>
          <p className="text-sm text-slate-300 mt-1">
            Regia da show TV, buzzer sullo smartphone e zero registrazione: ecco come iniziare in 10 secondi.
          </p>
        </div>

        <div className="space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={idx}
                className="rounded-xl border border-white/10 bg-slate-900/80 overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 px-4 py-3.5 text-left text-sm sm:text-base font-bold text-white hover:text-amber-300 transition-colors"
                >
                  <span>{item.q}</span>
                  <span className="text-amber-400 text-lg leading-none shrink-0">
                    {isOpen ? '−' : '+'}
                  </span>
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 text-sm text-slate-300 leading-relaxed border-t border-white/5 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
