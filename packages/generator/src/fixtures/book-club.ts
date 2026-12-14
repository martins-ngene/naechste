import type { AppSpecInput } from "../spec.js";

/** Covers every field type, two entities, custom navigation and no widget. */
export const bookClubSpec: AppSpecInput = {
  appId: "book_club_notes",
  name: "Book Club Notes",
  summary: "Track the books you read and the club meetings you attend.",
  description: "Keep a reading log with ratings and notes, and plan club meetings.",
  category: "social",
  entities: [
    {
      name: "Book",
      label: "Book",
      labelPlural: "Books",
      titleField: "title",
      fields: [
        { name: "title", label: "Title", type: "string", required: true },
        { name: "author", label: "Author", type: "string" },
        { name: "pages", label: "Pages", type: "number" },
        { name: "finished", label: "Finished", type: "boolean" },
        { name: "startedOn", label: "Started on", type: "date" },
        {
          name: "rating",
          label: "Rating",
          type: "enum",
          options: ["1", "2", "3", "4", "5"],
        },
        {
          name: "notes",
          label: "Notes",
          type: "text",
          description: "What you'd tell the club about it",
        },
      ],
    },
    {
      name: "Meeting",
      label: "Meeting",
      labelPlural: "Meetings",
      titleField: "topic",
      views: ["list", "form"],
      fields: [
        { name: "topic", label: "Topic", type: "string", required: true },
        { name: "startsAt", label: "Starts at", type: "datetime", required: true },
      ],
    },
  ],
  navigation: [
    { entity: "Book", label: "Reading log" },
    { entity: "Meeting", label: "Meetings" },
  ],
};
