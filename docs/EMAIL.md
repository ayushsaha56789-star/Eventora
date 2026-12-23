# Notification emails

Eventora can email people what appears in their notifications: booking requests and replies, quotations, payments, messages and so on. This is optional. Notifications always appear in the app, with or without emails, and no paid service is needed.

## Modes

Set `EVENTORA_MAIL` in `.env` or the environment:

| Mode | What happens | Default |
|---|---|---|
| `off` | No emails. Nothing is queued. | everywhere except `dev` |
| `log` | Each email is written to the backend's log instead of being sent, to see what would go out. | the `dev` profile |
| `smtp` | Emails are sent through the mail server you set (below). | |

The account page shows each person an **Email me my notifications** switch. It is on for new accounts. Until the server runs in `smtp` mode, the page says that emails aren't set up yet and keeps the choice for later.

## Try it on your own machine (free, nothing leaves it)

**In the log.** Run the backend in the default `dev` profile and register a new customer: the demo accounts never get emails. Send a booking request to the vendor that `vendor@eventora.test` runs, sign in as that vendor and accept it. Within 30 seconds the log shows the customer's email, starting with `Email not sent (eventora.mail.mode=log)`. The log then holds names, addresses and messages, so use `log` only on your own machine.

**In a mail catcher.** [Mailpit](https://mailpit.axllent.org/) is a free local mail server that keeps every email and shows them in a web page:

```bash
docker compose --profile mail up -d mail
```

Then, in `.env`:

```properties
EVENTORA_MAIL=smtp
MAIL_HOST=localhost
MAIL_PORT=1025
MAIL_SECURITY=none
MAIL_FROM=Eventora <bookings@eventora.test>
```

Restart the backend and open <http://localhost:8025> to see the emails. `MAIL_SECURITY=none` sends without encryption, so use it only for a mail catcher on your own machine.

## Send real emails

Any SMTP server works. Two that have been free to use (check their current terms and limits first):

- **A Gmail account.** Turn on 2-Step Verification, then create an app password in the Google account's security settings. Personal accounts have a daily sending limit (around 500 recipients) and are not meant for bulk mail, which suits a small or trial setup.

  ```properties
  EVENTORA_MAIL=smtp
  MAIL_HOST=smtp.gmail.com
  MAIL_PORT=587
  MAIL_SECURITY=starttls
  MAIL_USERNAME=your.address@gmail.com
  MAIL_PASSWORD=the-16-letter-app-password
  ```

  Leave `MAIL_FROM` empty or use the same Gmail address: Gmail sends from the account's own address.

- **A transactional mail service with a free plan**, such as Brevo. It gives you an SMTP host, a login and an SMTP key; use those as `MAIL_HOST`, `MAIL_USERNAME` and `MAIL_PASSWORD`. Set `MAIL_FROM` to a sender address that the service has verified.

Also set `EVENTORA_APP_URL` to the address people open the app at, such as `https://events.example.org`, so the links in the emails lead there. Keep the password in `.env` or the host's secret settings, never in a committed file. The backend never logs it.

| Variable | Default | Purpose |
|---|---|---|
| `EVENTORA_MAIL` | `off` (`log` in `dev`) | `off`, `log` or `smtp` |
| `MAIL_FROM` | the SMTP user name | The sender, as `Name <address>` or an address. Without a name, the emails come from "Eventora" |
| `EVENTORA_APP_URL` | `http://localhost:4200` | The start of the links in the emails |
| `MAIL_HOST`, `MAIL_PORT` | empty, `587` | The mail server. `MAIL_HOST` is needed in `smtp` mode |
| `MAIL_SECURITY` | `starttls` | `starttls` (port 587), `ssl` (port 465) or `none` (a local mail catcher only) |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | empty | The login, if the server needs one |

A setting that can't work, such as `smtp` without a host, a sender that isn't an address, or an app URL that isn't `http(s)://…`, stops the backend at startup with a message naming the variable.

## How emails are sent

- **Queued with the change.** When a notification is written, it is marked to be emailed in the same database transaction. A background job sends what is waiting every 30 seconds, at most 20 emails a run. A slow or broken mail server never slows down or undoes a booking.
- **In the reader's language.** The email is written when it is sent, in the language chosen on the account page (English or Hindi), with a link to the page in the app and a line at the end saying how to turn emails off.
- **Not sent** to demo accounts (their addresses aren't real), suspended accounts, people who turned emails off, or when the notification has already been read in the app. A notification still waiting after 2 days (for example, while the server was down) is not emailed any more.
- **Tried 3 times.** If the mail server refuses or can't be reached, the email is tried again 5 minutes later, then 10 minutes after that, and then given up. The backend log says so each time, without the email's content.
- **Once only.** Each notification is emailed at most once, even with more than one backend running: a run claims an email before sending it.
- **Plain text**, with `Auto-Submitted: auto-generated`, so mail programs don't send out-of-office replies to it. The subject is kept to one line, so text written by users can't add mail headers.

Notifications written while emails were off are never emailed later; turning emails on applies to new notifications.

## Limits

- **Email addresses aren't verified.** Registering doesn't confirm that the address belongs to the person, so someone could register with another person's address, and that person would get the notifications for that account until they turn them off with the link in the email. Turn on `smtp` only where this is acceptable, or add address confirmation first.
- **No daily cap.** The job sends up to 40 emails a minute. A free mail account has a daily limit of its own; above it, the mail server refuses and the emails are given up after 3 tries. They still appear in the app.
- **Only notifications.** No password reset, newsletter or marketing emails are sent.
- **No delivery tracking.** "Sent" means the mail server accepted the email, not that it reached the inbox.
