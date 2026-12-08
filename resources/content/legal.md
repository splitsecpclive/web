Last updated: December 8, 2026

## Terms & Conditions

All of the project's source code is provided on [GitHub](https://github.com/splitsecpclive) as-is, without any warranty or liability. For the full license terms, please see the MIT license, a copy of which can be found in each repository. The terms outlined below apply to the server, website and tray app hosted and published by the Developer (the "Instance"), and the limitations imposed within are not to be treated as restrictions on the usage of the project's source code.

You must not use automated tools, such as bots, scripts or any other software designed to mimic legitimate player activity, to sign in to the Instance, create accounts or lobbies, or play. You must not interfere with other players' games, try to gain access to accounts that are not yours, or try to disrupt the Instance.

The Instance shall not be used to aid in the process of training generative AI models, nor to help facilitate any events and/or transactions related to non-fungible tokens ("NFTs") or any form of cryptocurrency (e.g. Ethereum, Bitcoin).

Your access to the Instance may be revoked for any reason (including no reason) at the Developer's discretion. Reasons can include, but are not limited to: violation of these terms, intentional abuse of the Instance's features, harassment of other players, threats of violence towards the Developer or any of the project's contributors, use of the Instance for malicious purposes.

The Instance is a community project run in the Developer's free time. It may change, be unavailable or shut down at any time, and accounts, match history and replays may be lost.

## Privacy Policy

[WentTheFox](https://went.tf) ("us", "we", "our", or "Developer") operates this website (the "Site"), the game server that Split/Second connects to (the "Server") and the desktop app that connects the game to it (the "App"), collectively the "Project". This page informs you of our policies regarding the collection, use and disclosure of Personal Information we receive from users of the Project ("you", "User", or collectively "Users").

The Project is an unofficial community project, not affiliated with or endorsed by Disney or Black Rock Studio. Split/Second and its trademarks belong to their owners.

### Information Collection And Use

While using the Project we do not ask nor encourage you to provide us with any Personally Identifiable Information ("PII", "Personal Information") that can be used to identify you as an individual beyond what the features you choose to use need. PII may include, but is not limited to: your name, birth date, national identification numbers, e-mail address, location, phone number.

**Game accounts:** the Server stores each game account's name, a key derived from its password (from which the password cannot be read back), when it was made and, if you added it to a website account, which one. The Server also keeps the blocks between game accounts, and which game accounts played on each day, to count daily players.

**Matches are recorded permanently and publicly.** When a race is played through the Server, the match history records the lobby, its host, the mode, track, cars, and the names of the game accounts that took part, and anyone can see it on the Site. The Server may also keep a replay of the race: the game's own race traffic between the players, from which the Site draws the cars' positions. Anyone can watch a replay on the Site or download it, as the cars' positions and race events decoded from that traffic; the traffic itself is kept private and never served, as it holds details of the players' connections. Matches and replays are kept for as long as the Project runs and are not removed when you delete your account: your game accounts are made anonymous instead (see [Deleting Your Account](#deleting-your-account)). Statistics on the Site, such as the number of players online, are shown only as totals.

**Website accounts:** you can sign up with a username and a password, or sign in with Discord or Steam. When you sign in with Discord, we ask only for your Discord user ID, username, display name and avatar (the `identify` scope), never your e-mail address; when you sign in with Steam, Steam confirms your Steam ID and we read the name, avatar and custom profile URL from your public Steam profile. We store these to recognise you and to show them on your account page, and they are removed when you unlink the account. We never receive your Discord or Steam password.

- **E-mail address:** optional. If you give us one, we store it encrypted, together with a keyed hash of it from which the address cannot be read back, to find your account when you ask for a password reset. We use it only to send you a password reset link and never for newsletters or advertising.
- **Password:** we never store your password itself, only a one-way hash that cannot be turned back into the password.
- **Two-factor sign-in:** the secret of your authenticator app is stored encrypted, and your recovery codes only as hashes.
- **Passkeys:** we store the public part of each passkey you register and the name you gave it. The private key and any fingerprint or face data never leave your device.

This information is not removed from our database automatically if you stop using the Project, or deactivate your Discord or Steam account. You can delete it yourself, as described below, or reach out to us.

### Log Data

We collect information that your browser sends whenever you visit our Site ("Log Data"). This Log Data may include information such as your computer's IP address, browser type, browser version, the pages of our Site that you visit, and the time and date of your visit.

This Log Data is stored only within our server and is not shared with any third party. Log Data is used for diagnostic purposes, and shared with law enforcement agencies if explicitly requested. It is kept only until our server's log rotation discards it, and is not backed up.

To let your game take part in races, the Server needs your IP address while you are signed in: it is how the Server tells players apart and forwards race traffic between them. It is held in memory only, and is not stored with your account, in the match history or in replays. When the Server restarts, the connections of signed-in games, including their IP addresses, are saved, encrypted, so that games stay signed in; the saved copy is deleted when the Server starts again, or ignored and deleted if that takes longer than 5 minutes.

### Cookies

Cookies are files with small amount of data. Cookies are sent to your browser from a web site and stored on your computer's hard drive.

We use "cookies" to retain information. You can instruct your browser to refuse all cookies or to indicate when a cookie is being sent. However, if you do not accept cookies, you may not be able to use some portions of our Site.

Every visitor gets a session cookie, which holds a security token against cross-site request forgery and, once you sign in, keeps you signed in. Each session is stored on our server, encrypted, together with the IP address and browser (user agent) it was used from, which are encrypted as well, and is deleted once it expires. If you choose to be remembered when signing in, a cookie keeps you signed in across browser sessions for 400 days. If you want to stop being remembered you can either sign out or clear the cookies set by our Site.

### Your Rights

You have the right to ask us for a copy of the personal data we hold about you, to have it corrected or erased, to restrict its processing and to receive it in a portable format.

Signed in to the Site, you can do most of this yourself, on your account's Security page:

- **Download your data:** one file, in the portable JSON format, with everything the Site and the Server hold about you: your website account, e-mail address, linked Discord and Steam profiles, the names and dates of your passkeys, your sessions with their IP addresses and browsers, your game accounts, the blocks they made, the matches they played and the days they were counted as players. Secrets that only serve to check a sign-in (your password's hash, your two-factor secret and recovery codes, your passkeys' keys) are left out.
- **Delete a game account** or **delete your account**, as described below.

For anything else, such as data about a game account you never added to a website account, contact us using the methods described at the end of this document.

### Deleting Your Account

Deleting a game account, or your whole account, has to be confirmed with your website password, a two-factor code or a passkey, whichever your account has.

A deleted **game account** is made anonymous at once: it is renamed to "Deleted #" and a number, it is given a new random key so that nobody can sign in with it or claim it again, its blocks are removed, and whoever is playing on it is signed out. Its matches stay in the public match history under the new name.

When you delete your **website account**, you are signed out everywhere and the account is scheduled for deletion **14 days** later. Until then you can keep it, by signing in again or, if your account has an e-mail address, with the link we send to it. After the 14 days, all of your game accounts are made anonymous as above, and your website account is erased with its e-mail address, linked profiles, two-factor settings, passkeys and sessions. Copies may remain in our backups until they expire (see [Security](#security)).

You also have the right to lodge a complaint with a data protection supervisory authority, for example in the country where you live or work. The [European Data Protection Board](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en) lists the authorities of the EU member states.

### Security

The security of your Personal Information is important to us, but remember that no method of transmission over the Internet, or method of electronic storage, is 100% secure. While we strive to use commercially acceptable means to protect your Personal Information, we cannot guarantee its absolute security.

The Site makes use of HTTPS using modern TLS encryption suites to protect the integrity and secure transport of data between the browser and our Site, and is served directly from our own server, without a third-party proxy. The game's own connection to the Server uses the game's built-in encryption, which is weaker than HTTPS.

Our database and the replays are backed up, encrypted, to a storage provider. Data you have us delete may remain in these backups until they expire, which takes up to 14 days.

In the event of a security breach all users will be notified within 24 hours of discovery through a notice posted on this website.

## Changes & Revisions

The Terms & Conditions and Privacy Policy, collectively "Documents", are effective as of their last update date and will remain in effect except with respect to any changes in its provisions in the future, which will be in effect immediately after being posted on this page.

We reserve the right to update or change these Documents at any time and you should check this page periodically. Your continued use of the Project after we post any modifications to the Documents on this page will constitute your acknowledgment of the modifications and your consent to abide and be bound by the modified Documents.

If we make any material changes to these Documents, we will notify you by placing a prominent notice on our website.

## Contact Us

If you have any questions about these Documents or want to ask for the removal of any PII we store please contact us using any of the methods listed on the [Developer's website](https://went.tf/#contact), or open an issue on [GitHub](https://github.com/splitsecpclive).
