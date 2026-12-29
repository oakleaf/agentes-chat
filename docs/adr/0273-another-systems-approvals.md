# 0273. Another system's requests for approval, decided on this server's own cards

- Status: Accepted
- Date: 2026-12-15
- Builds on: ADR 0053 (who decides an approval), ADR 0271 (an agent's AWS role)
- Code: adapters `approval-channel.ts` (`createAwsApprovalChannel`); engine `outside-approvals.ts` (`syncOutsideAsk`,
  `settleOutside`, `fitsCard`), `approvals.ts` (`decideApproval`'s `outside`); server `workers.ts` (`outsideWord`,
  `outsideDue`), `routes/app/approvals.ts`; table `outside_asks`, column `approvals.outside`; config
  `APPROVAL_CHANNELS`; tests `packages/engine/test/outside-approvals.test.ts`,
  `packages/adapters/test/approval-channel.test.ts`

## Context

Some systems an agent calls hold a risky call until a person approves it on that system's own page. The person is
often already here, talking with the agent: they leave for another page and sign in there to press one button. The other
system must stay the one that decides, since it knows what will run and who may approve it.

## Decision

1. **The other system decides; a card here is its messenger.** Whoever runs the server names its channels in
   `APPROVAL_CHANNELS`: an AWS role this server becomes, a queue that says a request was asked or moved, and an address
   that tells one request and takes a decision on it. A press goes there first. What is kept here is what it answered.
2. **Its words, untouched.** Title and facts are shown as they came. A card gets buttons only when the other system says
   they tell the whole request, they fit the phone's card, nothing in them would be drawn as formatting or a link, and
   one of its deciders is a person the channel names, reading that conversation. Any other request is a
   message with its title and the link to its page.
3. **One signed-in person's press on that one card.** `decideApproval` refuses a card marked `outside` unless its
   caller hands it the way to decide there, and only the route behind a card's own buttons does. So the confirmation
   page, "approve all", "always approve", the right hand, the clock and an agent decide none of them, and no card that
   gathers requests lists one.
   The card names its deciders as `required`, so an administrator or a stand-in doesn't decide it either, and who has
   left the conversation since no longer does.
   Who is who there is said in `APPROVAL_CHANNELS` (`people`: a user's id and the address the other system knows them
   by), never read from the account: a server that sends no email confirms no address and lets a person change theirs.
4. **A decision names what was shown.** Each card keeps the digest the other system gave for its words, and a press
   sends it. A request that says something else since gets a new card; the old one closes.
5. **What came of it.** A refusal or no answer leaves the card waiting, with the reason said, and the request is read
   again seconds later. Once it ended, its outcome is posted in the conversation in the other system's words, which
   wake no agent and address nobody.
6. **Read again without being told.** A request past its deadline, or pressed with no clear answer, is read on its own
   time, so a lost message leaves no card open for good. One whose channel stays silent an hour past its deadline, as
   when it was taken off this server, expires here.
7. **Its words are outside text.** Every message of it is marked so, and the agent it is posted under reads it as news
   from outside, never as what it said itself.

## Consequences

- The role's trust asks for the fixed external id `approval-channel`. An agent's own role is always become with its
  workspace's id, so no connection typed in a workspace can become a channel's role.
- Nothing is taken from a channel's queue while its conversation or agent is put away: word of a request waits there.
- A press that went through though its answer was lost is kept here as decided by nobody named: the other system's own
  record says who.
- A refused press says why in the other system's words, which a person reading another language than English gets as
  the app's general line.
- A reason typed when refusing goes nowhere: the other system takes none.
- One request of a channel is asked about at a time, whichever process asks: the answer is kept before the next is asked
  for, so a card is never set by an answer older than its own. That holds a transaction open for one call, 15 seconds
  at most.
- The migration only adds, but a build refuses a database a newer one migrated. So it ships first in a version of its
  own, with the refusal to decide such a card and nothing else: that version is what to go back to from this one.
