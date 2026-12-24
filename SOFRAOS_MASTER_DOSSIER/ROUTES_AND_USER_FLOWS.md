# SofraOS — Routes, User Journeys & Workflows

---

## 1. Complete Application Route Map

| Route | Type | Access Control | Primary Purpose |
|---|---|---|---|
| `/` | Static | Public | Marketing landing page, live demo console, ROI calculator, pricing, Melor AI |
| `/m/[slug]` | Dynamic | Public (Geofence / Daily PIN / Rate Limit on order submit) | Customer 3D digital menu, cart, waiter calls, Sofra AI |
| `/pos` | Static | Optional `ScreenPinGate` (`?access=pin`) | Cloud Cashier POS terminal, ESC/POS printing, CSV export |
| `/dashboard` | Static | Restaurant session (`localStorage` / login) | Restaurant Owner 10-tab management console + Melor AI |
| `/kds` | Static | Optional `ScreenPinGate` + `ULTRA` plan | Kitchen Display System with live timers |
| `/queue` | Static | Optional `ScreenPinGate` + `ULTRA` plan | Customer Lobby TV order status display |
| `/admin` | Static | Super Admin username/password + optional GPS lock + 4-digit PIN for security tab | Platform Owner & Developer console + Admin AI |
| `/gps-sync` | Static | Pairing token (`?pair=...`) | Mobile browser GPS coordinate capture for restaurant setup |
| `/auth` | Static | Public | Authentication entry route |

---

## 2. Core User Journeys

### Journey A: Restaurant Owner Onboarding & Launch

```mermaid
flowchart LR
    A["Visits / Landing Page"] --> B["Clicks Start Free / Plan"]
    B --> C["Enters Name, +20 Phone, Gmail, Password"]
    C --> D["/api/auth-restaurant Duplicate Check"]
    D --> E["/api/email-otp 6-Digit Verification"]
    E --> F["InstaPay / Vodafone Cash + WhatsApp Receipt"]
    F --> G["Restaurant Created in Supabase (sofra_tenants)"]
    G --> H["Opens /dashboard -> Configures Menu, QR & GPS"]
```

- **Failure Points & Mitigations:** Duplicate email/phone returns `409 Conflict` with field-specific Egyptian Arabic message; Email OTP falls back to on-screen `demoCode` if Brevo key is unset or Resend lacks a verified domain.

### Journey B: Dine-In Customer QR Ordering

```mermaid
flowchart LR
    A["Scans Table QR (/m/slug?table=4)"] --> B["Browses 3D Menu / Asks Sofra AI"]
    B --> C["Adds Items + Addons to Cart"]
    C --> D["Clicks Confirm Order"]
    D --> E{"Geofencing Enabled?"}
    E -- Yes --> F["Checks GPS Distance <= Radius"]
    E -- No --> G{"Daily PIN Required?"}
    F -- Within Range --> G
    F -- Outside Range --> X["Blocked: Outside Restaurant Range"]
    G -- Valid PIN / Not Required --> H["Order Saved -> Realtime Push to /pos"]
```

### Journey C: Cashier Order Acceptance & Strict Thermal Printing

```mermaid
flowchart LR
    A["New Order Appears in /pos + Chime"] --> B["Cashier Reviews Items & Quick-Call Card"]
    B --> C["Clicks Accept & Print"]
    C --> D{"Printer Connected? (WebSerial / Kiosk)"}
    D -- No --> E["Blocked: Error Toast + Opens Printer Setup (Order Stays Pending)"]
    D -- Yes --> F["Prints 2 Copies (Customer + Kitchen 80mm/58mm)"]
    F --> G["Order Status -> 'preparing' -> Pushed to /kds & /queue"]
```
