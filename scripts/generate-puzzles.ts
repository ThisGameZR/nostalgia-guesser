import { config as loadEnv } from "dotenv";
import { createServiceClient } from "../src/lib/supabase/service";

loadEnv({ path: ".env.local", quiet: true });

async function main() {
  const days = Number(process.argv[2] ?? 14);
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("ensure_daily_puzzles", { p_days: days });

  if (error) {
    console.error(`Failed to generate puzzles: ${error.message}`);
    process.exit(1);
  }

  const { data: puzzles } = await supabase
    .from("daily_puzzles")
    .select("puzzle_date, puzzle_number")
    .order("puzzle_date", { ascending: true });

  console.log(`Ensured ${data} puzzle days.`);
  for (const puzzle of puzzles ?? []) {
    console.log(`  #${puzzle.puzzle_number}  ${puzzle.puzzle_date}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
