import { describe, expect, it } from "vitest";
import { bookClubSpec } from "../fixtures/book-club.js";
import { leaveRequestsSpec } from "../fixtures/leave-requests.js";
import { specToFiles } from "./index.js";

const options = { date: new Date("2026-12-14T12:00:00Z") };

describe.each([
  ["leave_desk", leaveRequestsSpec],
  ["book_club_notes", bookClubSpec],
])("specToFiles(%s)", (name, spec) => {
  const files = specToFiles(spec, options);

  it("renders the expected file tree", () => {
    expect(files.map((f) => f.path)).toMatchSnapshot();
  });

  it("is deterministic", () => {
    expect(specToFiles(spec, options)).toEqual(files);
  });

  // LICENSE and the prebuilt bundle are large and checked separately.
  const reviewable = files.filter(
    (f) => f.path !== "LICENSE" && !f.path.startsWith("js/") && !f.path.startsWith("css/"),
  );

  it.each(reviewable.map((f) => [f.path, f.contents]))(
    "renders %s",
    async (path, contents) => {
      await expect(contents).toMatchFileSnapshot(`__snapshots__/${name}/${path}.snap`);
    },
  );

  it("ships the prebuilt frontend named after the app", () => {
    const bundle = files.find((f) => f.path === `js/${name}-main.mjs`);
    expect(bundle?.contents).toContain(`"${name}"`);
    expect(bundle?.contents).not.toContain("naechste_app");
    expect(bundle?.contents).not.toContain("sourceMappingURL");
    expect(files.some((f) => f.path === `css/${name}-main.css`)).toBe(true);
  });

  it("ships the AGPL license", () => {
    const license = files.find((f) => f.path === "LICENSE")!;
    expect(license.contents).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
  });
});

describe("specToFiles", () => {
  it("adds new columns to an existing table when an installed app is changed", () => {
    const entity = leaveRequestsSpec.entities[0]!;
    const changed = {
      ...leaveRequestsSpec,
      entities: [{ ...entity, fields: [...entity.fields, { name: "dueDate", label: "Due date", type: "date" as const }] }],
    };
    const migration = specToFiles(changed, options).find((f) => f.path.startsWith("lib/Migration/"))!.contents;
    const update = migration.slice(migration.indexOf("} else {"));
    expect(update).toContain("$schema->getTable('leave_desk_leave_request')");
    expect(update).toContain("if (!$table->hasColumn('due_date')) {");
    expect(update).toContain("$table->addColumn('due_date', Types::STRING, ['notnull' => false, 'length' => 10]);");
  });

  it("only renders a dashboard widget when the spec asks for one", () => {
    const withWidget = specToFiles(leaveRequestsSpec, options).map((f) => f.path);
    const without = specToFiles(bookClubSpec, options).map((f) => f.path);
    expect(withWidget).toContain("lib/Dashboard/LeaveRequestWidget.php");
    expect(without.some((p) => p.startsWith("lib/Dashboard/"))).toBe(false);
  });

  it("escapes user text in info.xml and PHP strings", () => {
    const files = specToFiles(
      {
        ...leaveRequestsSpec,
        name: `Leave <Desk> & "Co"`,
        description: "Ends with ]]> on purpose",
        dashboardWidget: { entity: "LeaveRequest", title: "Bob's requests" },
      },
      options,
    );
    const info = files.find((f) => f.path === "appinfo/info.xml")!.contents;
    expect(info).toContain("<name>Leave &lt;Desk&gt; &amp; &quot;Co&quot;</name>");
    expect(info).not.toContain("]]> on purpose");
    const widget = files.find((f) => f.path === "lib/Dashboard/LeaveRequestWidget.php")!.contents;
    expect(widget).toContain("return 'Bob\\'s requests';");
  });

  it("names the migration after the version and date", () => {
    const paths = specToFiles(leaveRequestsSpec, { ...options, version: "1.2.3" }).map((f) => f.path);
    expect(paths).toContain("lib/Migration/Version1023Date20261214120000.php");
  });

  it("writes website and repository when a repository URL is given", () => {
    const info = specToFiles(leaveRequestsSpec, {
      ...options,
      repositoryUrl: "https://github.com/ada/leave_desk.git",
    }).find((f) => f.path === "appinfo/info.xml")!.contents;
    expect(info).toContain("<category>organization</category>\n\t<website>https://github.com/ada/leave_desk</website>");
    expect(info).toContain('<repository type="git">https://github.com/ada/leave_desk.git</repository>');
  });

  it("rejects invalid specs", () => {
    expect(() => specToFiles({ ...leaveRequestsSpec, appId: "Nope" })).toThrow("Invalid app spec");
  });
});
