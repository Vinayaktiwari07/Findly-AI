# Findly AI · Demo and viva guide

## Three-minute classroom demonstration

**0:00–0:35 · Explain the problem.** Open the offline HTML in a current desktop browser. “Imagine you left a black watch near the library. A student has already handed it in, but they called it a wristwatch. A keyword search can miss it. Findly lets you search by appearance and compare the reports.”

**0:35–1:05 · Search by photo.** Select the camera inside search, then **Try sample smartwatch**. Open the found **Black smartwatch** at Central Library. Compare its photo with the sample and examine the suggested reports. Point out that direct photo search and combined report matching have different scores.

**1:05–1:45 · Submit a claim.** Choose **Claim this item**. Link the existing lost watch if desired. Enter “A tiny star is etched under the lower strap” as the fictional private proof. Submit and check the pending status. Say why the distinguishing mark should stay off the public board.

**1:45–2:25 · Confirm a return.** Switch to **Desk view**. In the desk Claims tab compare the proof with the private note. Select **Approve pickup** and enter “Physical item checked at the desk”. Switch to **Student view**, open **Claims** and read the six-digit code. Switch back to **Desk view**, choose **Verify pickup code** and enter it. Show the returned status and recent activity. Real staff should check the person and object before entering any code.

**2:25–3:00 · Explain the evidence.** “The full AI server uses pretrained CLIP. With twelve synthetic queries, photo search got nine correct first choices. Combined ranking got eight. The right item appeared in the first three for all twelve queries. This is why we show a shortlist and require staff review.” Open the evaluation PDF to the glasses example.

To start over, open the demo profile menu and use its reset option. Reset removes changes made to that browser demo. The role switch exists in the simulation only.

## Demonstrate the actual CLIP server

1. Start the AI version. Create the first desk account in a normal browser profile. Keep this window open.
2. Create a student account in a private window at the same printed URL. Choose **I lost an item**, upload `static/items/b0.jpg`, and enter “Black wristwatch”, “Square display and a black band”, Watches and Central Library. Choose a time about an hour ago.
3. Back in the desk account, select **I found an item**. Use `static/items/a0.jpg`, “Black smartwatch”, “A dark watch with a square face”, Watches and Central Library. Choose a later time and add “Star below the lower strap” in the private note.
4. For a distractor, post `static/items/c0.jpg` as another find with the same location, a round face and a different private detail. Let the student compare photos and signal scores. Refresh the student page or allow one poll for alerts.
5. Use the student account to claim the square watch. The desk must compare evidence before approval. Finish the handover using the preceding steps in the two separate browser profiles. No account can claim its own report.
6. For an extra demonstration create a QR tag in the student profile, download its PNG, then scan the PNG from the desk account on the same server. Select a location and check the student’s notifications. Revoke the label and observe that the previous token no longer works.

## Questions a panel may ask

**What did you build yourself?** The data model, application flows, modular matching functions, score explanations, FAISS candidate selection, review logic, tests and evaluation. CLIP and MobileNet are pretrained models. This project uses them for inference and does not claim original foundation-model training.

**Why combine signals?** A photo is useful for appearance. Location helps narrow down several identical watches. The date helps distinguish last week's report. Similar descriptions can also mislead the ranker, as the glasses and keys examples show.

**What happens if the owner has no photo?** The photo weight drops out and the remaining active weights are normalized. With no usable category or location, captions and time carry the decision.

**Why FAISS?** It selects a smaller candidate set for expensive comparisons. The full server uses exact inner products on small galleries and an approximate HNSW graph for larger vector pools. Approximate retrieval can miss neighbors. Evaluate on real campus vectors before tuning.

**What does 80/100 mean?** It is a similarity score from the available signals. It gives no measured probability that a claimant is the owner.

**What is MRR?** A correct first result gets 1, second gets 1/2 and third gets 1/3. Average those numbers over the queries. An absent correct result gets zero.

**Can two students collect one watch?** Staff can reserve an open item for one claim at a time. Database transactions serialize competing updates. A successful handover invalidates the pickup code and closes competing open claims.

**What if someone copies a QR tag?** They could send a misleading location. Scans create notifications only. The code does not grant access to the owner’s identity or the item.

**What would a real pilot measure?** Use permissioned reports with multiple views, similar-looking items, no-match cases and different lighting. Hold out whole item identities. Measure Recall@K, false alerts per query, claim disputes, verified return time and end-to-end latency. Review retention, deletion and access with the campus office.
