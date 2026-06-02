import React, { useState, useEffect } from 'react';
import { Calendar, dateFnsLocalizer } from 'react-big-calendar';
import withDragAndDrop from 'react-big-calendar/lib/addons/dragAndDrop';
import { format, parse, startOfWeek, getDay, addMinutes } from 'date-fns';
import { nb } from 'date-fns/locale/nb';
import { supabase } from './supabaseClient';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css';
import './App.css';

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek,
  getDay,
  locales: { 'nb-NO': nb }
});

const withDnDFunction = withDragAndDrop.default || withDragAndDrop;
const DnDCalendar = withDnDFunction(Calendar);

const EventKomponent = ({ event }) => {
  return (
    <div style={{ lineHeight: '1.2', padding: '1px', overflow: 'hidden', wordBreak: 'break-word' }}>
      <div style={{ fontWeight: 'bold', fontSize: '13px', marginBottom: '1px', whiteSpace: 'normal' }}>
        {event.elevNavn}
      </div>
      <div style={{ fontSize: '11px', opacity: '0.9', marginBottom: '1px' }}>
        {event.larer} - Bil {event.bil}
      </div>
      <div style={{ fontSize: '10px', fontWeight: '500', opacity: '0.85' }}>
        kl. {format(event.start, 'HH:mm')} - {format(event.end, 'HH:mm')}
      </div>
    </div>
  );
};

function App() {
  const [events, setEvents] = useState([]);
  const [filterBil, setFilterBil] = useState("alle");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState('work_week');
  const [sokElesTekst, setSokElevTekst] = useState("");
  const [aktivBruker, setAktivBruker] = useState("Lærer 1");

  // NY: State for å velge om man vil se kun egne timer i kalenderen
  const [visKunEgneTimer, setVisKunEgneTimer] = useState(false);

  // States for POPUP / MODAL
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [elev, setElev] = useState("");
  const [valgtDatoObjekt, setValgtDatoObjekt] = useState(null);
  const [varighet, setVarighet] = useState("60");
  const [bil, setBil] = useState("1");
  const [larer, setLarer] = useState("Lærer 1");

  useEffect(() => {
    hentTimer();
  }, []);

  useEffect(() => {
    if (aktivBruker !== "Admin") {
      setLarer(aktivBruker);
    }
  }, [aktivBruker]);

  const hentTimer = async () => {
    const { data, error } = await supabase.from('timer').select('*');
    if (error) {
      console.error('Feil ved henting av data:', error);
    } else {
      const formaterteTimer = data.map(time => {
        const råTittel = time.title || "";
        const rensetNavn = råTittel.split(" (")[0] || "Ukjent elev";
        return {
          id: time.id,
          title: time.title,
          elevNavn: rensetNavn,
          start: new Date(time.start_tid),
          end: new Date(time.slutt_tid),
          bil: time.bil,
          larer: time.larer
        };
      });
      setEvents(formaterteTimer);
    }
  };

  const unikeElever = [...new Set(events.map(e => e.elevNavn))].filter(Boolean).sort();

  const flyttTime = async ({ event, start, end }) => {
    if (aktivBruker !== "Admin" && event.larer !== aktivBruker) {
      alert(`⛔ SPERRET: Du har ikke tilgang til å flytte timene til ${event.larer}.`);
      return;
    }

    const nyStart = new Date(start).getTime();
    const nySlutt = new Date(end).getTime();

    const harKollisjon = events.some(eksisterendeTime => {
      if (eksisterendeTime.id === event.id) return false;
      const eksisterendeStart = new Date(eksisterendeTime.start).getTime();
      const eksisterendeSlutt = new Date(eksisterendeTime.end).getTime();
      const overlapper = nyStart < eksisterendeSlutt && nySlutt > eksisterendeStart;
      
      if (overlapper) {
        if (eksisterendeTime.bil === event.bil) return true;
        if (eksisterendeTime.larer === event.larer) return true;
      }
      return false;
    });

    if (harKollisjon) {
      alert("⚠️ SPERRET: Kunne ikke flytte timen fordi bilen eller læreren er opptatt på det nye tidspunktet.");
      return;
    }

    const { error } = await supabase
      .from('timer')
      .update({
        start_tid: start.toISOString(),
        slutt_tid: end.toISOString()
      })
      .eq('id', event.id);

    if (error) {
      alert("Kunne ikke oppdatere timen i databasen: " + error.message);
    } else {
      const oppdaterteEvents = events.map(e => {
        if (e.id === event.id) return { ...e, start, end };
        return e;
      });
      setEvents(oppdaterteEvents);
    }
  };

  const leggTilTimeSubmit = async (e) => {
    e.preventDefault();
    if (!elev || !valgtDatoObjekt || !bil) return;

    const startTid = valgtDatoObjekt;
    const sluttTid = addMinutes(startTid, parseInt(varighet));

    const harKollisjon = events.some(eksisterendeTime => {
      const overlapper = startTid < eksisterendeTime.end && sluttTid > eksisterendeTime.start;
      if (overlapper && (eksisterendeTime.bil === bil || eksisterendeTime.larer === larer)) {
        return true;
      }
      return false;
    });

    if (harKollisjon) {
      alert("⚠️ SPERRET: Ressursen eller læreren er opptatt på dette tidspunktet.");
      return;
    }

    const { data, error } = await supabase
      .from('timer')
      .insert([{
        title: `${elev} (${larer} - Bil ${bil})`,
        start_tid: startTid.toISOString(),
        slutt_tid: sluttTid.toISOString(),
        bil: bil,
        larer: larer
      }])
      .select();

    if (error) {
      alert('Kunne ikke lagre timen: ' + error.message);
    } else {
      const nyTime = {
        id: data[0].id,
        title: data[0].title,
        elevNavn: elev,
        start: new Date(data[0].start_tid),
        end: new Date(data[0].slutt_tid),
        bil: data[0].bil,
        larer: data[0].larer
      };
      setEvents([...events, nyTime]);
      setElev("");
      setIsModalOpen(false);
    }
  };

  const slettTime = async (id, eventLarer) => {
    if (aktivBruker !== "Admin" && eventLarer !== aktivBruker) {
      alert(`⛔ SPERRET: Du har ikke tilgang til å slette timene til ${eventLarer}.`);
      return;
    }

    if (!window.confirm("Vil du slette denne timen permanent?")) return;
    const { error } = await supabase.from('timer').delete().eq('id', id);
    if (error) {
      alert('Kunne ikke slette timen: ' + error.message);
    } else {
      setEvents(events.filter(e => e.id !== id));
    }
  };

  const handleSelectSlot = (slotInfo) => {
    setValgtDatoObjekt(slotInfo.start);
    
    const diffMs = new Date(slotInfo.end) - new Date(slotInfo.start);
    const diffMins = Math.round(diffMs / 60 / 1000);
    const beregnetVarighet = diffMins > 0 ? diffMins.toString() : "60";
    setVarighet(beregnetVarighet);

    const startSjekk = slotInfo.start;
    const sluttSjekk = addMinutes(startSjekk, parseInt(beregnetVarighet));
    
    const opptatteBiler = events
      .filter(e => startSjekk < e.end && sluttSjekk > e.start)
      .map(e => e.bil);

    if (filterBil !== "alle" && !opptatteBiler.includes(filterBil)) {
      setBil(filterBil);
    } else {
      const ledigBil = ["1", "2", "3"].find(b => !opptatteBiler.includes(b));
      setBil(ledigBil || "");
    }

    setElev("");
    setIsModalOpen(true);
  };

  const hentLedigeBiler = () => {
    if (!valgtDatoObjekt) return ["1", "2", "3"];
    const startSjekk = valgtDatoObjekt;
    const sluttSjekk = addMinutes(startSjekk, parseInt(varighet));
    const opptatteBiler = events
      .filter(e => startSjekk < e.end && sluttSjekk > e.start)
      .map(e => e.bil);
    return ["1", "2", "3"].filter(b => !opptatteBiler.includes(b));
  };

  const ledigeBiler = hentLedigeBiler();

  useEffect(() => {
    if (isModalOpen && ledigeBiler.length > 0 && !ledigeBiler.includes(bil)) {
      setBil(ledigeBiler[0]);
    }
  }, [varighet, isModalOpen]);

  // KALENDERFILTRERING: Tar nå hensyn til både søk, bil og om man kun vil se "egne" timer
  const filtrerteEvents = events.filter(e => {
    const matcherBil = filterBil === "alle" || e.bil === filterBil;
    const matcherSok = e.elevNavn.toLowerCase().includes(sokElesTekst.toLowerCase());
    const matcherEgen = !visKunEgneTimer || aktivBruker === "Admin" || e.larer === aktivBruker;
    return matcherBil && matcherSok && matcherEgen;
  });

  const elevHistorikk = events
    .filter(e => sokElesTekst && e.elevNavn.toLowerCase().includes(sokElesTekst.toLowerCase()))
    .sort((a, b) => b.start - a.start);

  // DYNAMISK DAGENS PLAN: Viser kun timene til innlogget lærer (Admin ser alt)
  const dagensTimer = events.filter(e => {
    const erIDag = new Date(e.start).toDateString() === new Date().toDateString();
    const erMinTime = aktivBruker === "Admin" || e.larer === aktivBruker;
    return erIDag && erMinTime;
  });

  const TIMEPRIS = 900;
  const totaltFaktiskeTimer = events.reduce((sum, current) => {
    const varighetTimer = (current.end - current.start) / (1000 * 60 * 60);
    return sum + varighetTimer;
  }, 0);
  const estimertOmsetning = totaltFaktiskeTimer * TIMEPRIS;

  const bilStatistikk = events.reduce((acc, current) => {
    const varighetTimer = (current.end - current.start) / (1000 * 60 * 60);
    acc[current.bil] = (acc[current.bil] || 0) + varighetTimer;
    return acc;
  }, { "1": 0, "2": 0, "3": 0 });

  const larerStatistikk = events.reduce((acc, current) => {
    const varighetTimer = (current.end - current.start) / (1000 * 60 * 60);
    acc[current.larer] = (acc[current.larer] || 0) + varighetTimer;
    return acc;
  }, { "Lærer 1": 0, "Lærer 2": 0, "Lærer 3": 0 });

  return (
    <div className="app-container">
      <div className="app-header">
        <h1>Kjøreskole-dashbord</h1>
        <div className="user-selector">
          <label>Aktiv bruker: </label>
          <select value={aktivBruker} onChange={(e) => setAktivBruker(e.target.value)}>
            <option value="Lærer 1">Lærer 1</option>
            <option value="Lærer 2">Lærer 2</option>
            <option value="Lærer 3">Lærer 3</option>
            <option value="Admin">Admin 🛠️</option>
          </select>
        </div>
      </div>
      
      <div className="dashboard-grid">
        <div className="sidebar">
          <div className="search-container">
            <h3>Søk etter elev</h3>
            <input 
              type="text" 
              placeholder="Søk på navn..." 
              value={sokElesTekst} 
              onChange={(e) => setSokElevTekst(e.target.value)}
              className="search-input"
            />
            {sokElesTekst && (
              <button className="clear-search" onClick={() => setSokElevTekst("")}>Tøm søk</button>
            )}
          </div>

          {sokElesTekst && (
            <div className="elev-historikk">
              <h3>Historikk for "{sokElesTekst}"</h3>
              <p><strong>Totalt antall timer:</strong> {elevHistorikk.length}</p>
              {elevHistorikk.length > 0 ? (
                <ul className="historikk-liste">
                  {elevHistorikk.map(e => (
                    <li key={e.id}>
                      <strong>{format(e.start, 'dd.MM.yyyy')}</strong> kl. {format(e.start, 'HH:mm')}<br/>
                      <small>{e.larer} • Bil {e.bil}</small>
                    </li>
                  ))}
                </ul>
              ) : <p>Ingen treff på dette navnet.</p>}
            </div>
          )}

          {/* REVIDERT DAGENS PLAN */}
          <div className="dagens-plan">
            <h3>{aktivBruker === "Admin" ? "Dagens plan (Hele skolen)" : `Min kjøreplan i dag`} ({dagensTimer.length})</h3>
            {dagensTimer.length > 0 ? (
              <ul>
                {dagensTimer.map(e => <li key={e.id}>• {e.title}<br/>kl. {format(e.start, 'HH:mm')}</li>)}
              </ul>
            ) : <p>Ingen kjøretimer planlagt i dag.</p>}
          </div>

          <div className="statistikk-container">
            <h3>Nøkkeltall (Totalt)</h3>
            <div className="stat-item">
              <span>Aktivitet:</span> <strong>{totaltFaktiskeTimer.toFixed(1)} timer generert</strong>
            </div>
            <div className="stat-item">
              <span>Est. verdi:</span> <strong>{Math.round(estimertOmsetning).toLocaleString('no-NO')} kr</strong>
            </div>
            
            <h4 style={{ margin: '12px 0 5px 0', fontSize: '13px' }}>Timer per bil:</h4>
            <div className="stat-mini-grid">
              <div>Bil 1: <strong>{bilStatistikk["1"].toFixed(1)} t</strong></div>
              <div>Bil 2: <strong>{bilStatistikk["2"].toFixed(1)} t</strong></div>
              <div>Bil 3: <strong>{bilStatistikk["3"].toFixed(1)} t</strong></div>
            </div>

            <h4 style={{ margin: '12px 0 5px 0', fontSize: '13px' }}>Timer per lærer:</h4>
            <div className="stat-mini-grid-larere">
              <div>Lærer 1: <strong>{larerStatistikk["Lærer 1"].toFixed(1)} t</strong></div>
              <div>Lærer 2: <strong>{larerStatistikk["Lærer 2"].toFixed(1)} t</strong></div>
              <div>Lærer 3: <strong>{larerStatistikk["Lærer 3"].toFixed(1)} t</strong></div>
            </div>
          </div>
        </div>

        <div className="calendar-section">
          <div className="kalender-header-avansert">
            <div className="filter-gruppe">
              <label>Vis bil: </label>
              <select value={filterBil} onChange={(e) => setFilterBil(e.target.value)}>
                <option value="alle">Alle biler</option>
                <option value="1">Bil 1</option>
                <option value="2">Bil 2</option>
                <option value="3">Bil 3</option>
              </select>
            </div>

            {/* NY FILTER-KNAPP FOR LÆRER */}
            {aktivBruker !== "Admin" && (
              <button 
                className={`toggle-mine-timer-btn ${visKunEgneTimer ? 'aktiv' : ''}`}
                onClick={() => setVisKunEgneTimer(!visKunEgneTimer)}
              >
                {visKunEgneTimer ? "🟢 Viser kun mine timer" : "⚪ Vis kun mine timer"}
              </button>
            )}
          </div>
          
          <DnDCalendar
            selectable
            localizer={localizer}
            events={filtrerteEvents}
            date={currentDate}
            onNavigate={(newDate) => setCurrentDate(newDate)}
            view={view}
            onView={(newView) => setView(newView)}
            views={['month', 'work_week', 'day']}
            defaultView="work_week"
            step={30}
            timeslots={2}
            min={new Date(0, 0, 0, 6, 0, 0)}
            max={new Date(0, 0, 0, 22, 0, 0)}
            onSelectSlot={handleSelectSlot}
            onSelectEvent={(event) => slettTime(event.id, event.larer)}
            components={{
              event: EventKomponent
            }}
            onEventDrop={flyttTime}
            onEventResize={flyttTime}
            resizable
            style={{ height: 650 }}
            eventPropGetter={(event) => {
              let className = '';
              if (event.bil === '1') className = 'bil-1';
              else if (event.bil === '2') className = 'bil-2';
              else if (event.bil === '3') className = 'bil-3';
              return { className };
            }}
            dayPropGetter={(date) => {
              const iDag = new Date();
              if (
                date.getDate() === iDag.getDate() &&
                date.getMonth() === iDag.getMonth() &&
                date.getFullYear() === iDag.getFullYear()
              ) {
                return { className: 'dagens-kolonne-uthevet' };
              }
              return {};
            }}
            slotPropGetter={(date) => {
              if (new Date(date).getHours() % 2 === 0) {
                return { className: 'partalls-time-boks' };
              }
              return {};
            }}
          />
        </div>
      </div>

      {isModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <h3>Ny kjøretime</h3>
            
            <div className="modal-tid-info">
              <strong>Tid:</strong> {valgtDatoObjekt && format(valgtDatoObjekt, "eeee d. MMMM 'kl.' HH:mm", { locale: nb })}
            </div>

            <form onSubmit={leggTilTimeSubmit}>
              <label>Elev (Velg eller skriv inn ny)</label>
              <input 
                list="elever-liste" 
                value={elev} 
                onChange={(e) => setElev(e.target.value)} 
                placeholder="Søk eller skriv navn..." 
                required 
              />
              <datalist id="elever-liste">
                {unikeElever.map(navn => <option key={navn} value={navn} />)}
              </datalist>

              <label>Varighet</label>
              <select value={varighet} onChange={(e) => setVarighet(e.target.value)}>
                <option value="45">45 minutter (Enkelttime)</option>
                <option value="60">60 minutter (1 time)</option>
                <option value="90">90 minutter (Dobbelttime)</option>
                <option value="120">120 minutter (Langtime)</option>
              </select>

              <label>Kjørelærer</label>
              <select 
                value={larer} 
                onChange={(e) => setLarer(e.target.value)}
                disabled={aktivBruker !== "Admin"}
              >
                <option value="Lærer 1">Lærer 1</option>
                <option value="Lærer 2">Lærer 2</option>
                <option value="Lærer 3">Lærer 3</option>
              </select>

              <label>Bil (Viser kun ledige biler)</label>
              {ledigeBiler.length > 0 ? (
                <select value={bil} onChange={(e) => setBil(e.target.value)} required>
                  {ledigeBiler.map(b => (
                    <option key={b} value={b}>Bil {b}</option>
                  ))}
                </select>
              ) : (
                <div className="ingen-biler-feil">⚠️ Ingen ledige biler på dette tidspunktet!</div>
              )}

              <div className="modal-buttons">
                <button type="button" className="cancel-btn" onClick={() => setIsModalOpen(false)}>Avbryt</button>
                <button type="submit" className="save-btn" disabled={ledigeBiler.length === 0}>Lagre time</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;