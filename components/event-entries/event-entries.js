/**
 * @param {Date} date
 * @returns {string}
 */
function formatDateForTimeEntry(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day))
    .toLocaleDateString("es-AR", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      // dateString is an already-normalized event calendar date, not an instant.
      timeZone: "UTC",
    })
    .toUpperCase();
}

/**
 * This components assumesthat:
 * - slotted events are sorted in ascending order by time
 * - slotted events have a date attribute in YYYY-MM-DD format
 */
customElements.define(
  "event-entries",
  class extends HTMLElement {
    constructor() {
      super().attachShadow({ mode: "open" }).innerHTML = /*html*/ `
        <style>
          [hidden] {
            display: none !important;
          }
          slot[date] {
            display: flex;
            flex-flow: row wrap;
            align-items: flex-start;
            justify-content: center;
            gap: 2rem;
            max-width: 100%;
          }
        </style>
        <slot name="loading" part="loading">
          <p part="loading" style="text-align: center">· · ·</p>
        </slot>
        <slot></slot>
      `;

      this.root = this.shadowRoot ? this.shadowRoot : this;
      this.loadingSlot = this.root.querySelector("slot[name='loading']");
      this.dates = []; // Store dates (YYYY-MM-DD) present in the slotted events

      this.root.addEventListener("slotchange", this);
      // Observe attribute changes on eventEntry elements to update visibility of date groups
      this.dateGroupsVisibilityObserver = new MutationObserver((mutations) =>
        this.updateDateGroupsVisibility(mutations.map((mutation) => mutation.target.slot).filter(Boolean)),
      );
    }

    handleEvent(event) {
      if (event.type !== "slotchange" || event.target === this.loadingSlot) return;
      const date = event.target.getAttribute("date");
      if (date) {
        this.updateDateGroupsVisibility([date]);
        return;
      }
      this.loadingSlot.hidden = true;

      for (const eventEntry of event.target.assignedElements({ flatten: true })) {
        this.appendEventEntryToDateSlot(eventEntry);
        // Track hidden/excluded attribute changes to update time entries visibility
        this.dateGroupsVisibilityObserver.observe(eventEntry, { attributeFilter: ["hidden", "excluded"] });
      }

      // Update visibility once after all elements are assigned
      this.updateDateGroupsVisibility(this.dates);
    }

    /**
     * Appends an event entry to the corresponding named slot, or creates it if it doesn't exist
     * @param {HTMLElement} eventEntry - The event entry to append
     */
    appendEventEntryToDateSlot(eventEntry) {
      const date = eventEntry.getAttribute("date");
      eventEntry.slot = date;

      if (!this.dates.includes(date)) {
        this.dates.push(date);
        const template = document.createElement("template");
        template.innerHTML = /*html*/ `
            <time date="${date}" part="date-label">
              ${formatDateForTimeEntry(date)}
            </time>
            <slot date="${date}" name="${date}" hidden></slot>
          `;
        this.root.appendChild(template.content.cloneNode(true));
      }
    }

    /**
     * Adds a time entry for the given date
     * @param {string} dateString - The date in YYYY-MM-DD format
     */
    addTimeEntry(dateString) {
      const timeEntry = document.createElement("time");
      timeEntry.setAttribute("date", dateString);
      timeEntry.setAttribute("part", "date-label");
      timeEntry.textContent = formatDateForTimeEntry(dateString);
      this.root.appendChild(timeEntry);
    }

    /**
     * Hides the date label and slot together so empty groups leave no gap.
     * @param {string[]} dates - The dates to update
     */
    updateDateGroupsVisibility(dates) {
      dates.forEach((date) => {
        const timeEntry = this.root.querySelector(`time[date="${date}"]`);
        const visibleEventInGroup = this.querySelector(`[slot="${date}"]:not([hidden]):not([excluded])`);
        timeEntry.hidden = !visibleEventInGroup;
        timeEntry.nextElementSibling.hidden = timeEntry.hidden;
      });
    }

    disconnectedCallback() {
      this.dateGroupsVisibilityObserver?.disconnect();
    }
  },
);
