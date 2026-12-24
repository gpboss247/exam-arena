import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgAdapterOptions } from "../src/server/pg-options";

/**
 * Development seed data. Safe to re-run: existing users and quizzes are
 * skipped, nothing is ever deleted, overwritten or updated, and no attempts
 * are created. Run with `npm.cmd run db:seed`.
 */

const DEMO_PASSWORD = "ArenaDemo2026!";
const DEMO_EMAIL_DOMAIN = "examarena.test";
const CLOSES_IN_DAYS = 365;

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl || databaseUrl.trim().length === 0) {
  throw new Error("DATABASE_URL is missing. The seed needs the development database URL in .env.");
}

const adapter = new PrismaPg(pgAdapterOptions(databaseUrl));
const prisma = new PrismaClient({ adapter });

type DemoPerson = { fullName: string; email: string; displayName: string };

const demoUsers: DemoPerson[] = [
  { fullName: "Onaimor Gift", email: "onaimor.gift@examarena.test", displayName: "Onaimor G." },
  { fullName: "Amara Okoye", email: "amara.okoye@examarena.test", displayName: "Amara O." },
  { fullName: "Daniel Mensah", email: "daniel.mensah@examarena.test", displayName: "Daniel M." },
  { fullName: "Priya Raghavan", email: "priya.raghavan@examarena.test", displayName: "Priya R." },
  { fullName: "Lucas Ferreira", email: "lucas.ferreira@examarena.test", displayName: "Lucas F." },
  { fullName: "Mei Lin Chen", email: "mei.chen@examarena.test", displayName: "Mei C." },
  { fullName: "Tomas Novak", email: "tomas.novak@examarena.test", displayName: "Tomas N." },
  { fullName: "Zainab Bello", email: "zainab.bello@examarena.test", displayName: "Zainab B." },
  { fullName: "Elliot Whitfield", email: "elliot.whitfield@examarena.test", displayName: "Elliot W." },
  { fullName: "Sofia Marchetti", email: "sofia.marchetti@examarena.test", displayName: "Sofia M." },
  { fullName: "Kofi Asante", email: "kofi.asante@examarena.test", displayName: "Kofi A." },
  { fullName: "Hannah Lindqvist", email: "hannah.lindqvist@examarena.test", displayName: "Hannah L." },
  { fullName: "Rahul Iyer", email: "rahul.iyer@examarena.test", displayName: "Rahul I." },
  { fullName: "Camila Duarte", email: "camila.duarte@examarena.test", displayName: "Camila D." },
  { fullName: "Noah Brennan", email: "noah.brennan@examarena.test", displayName: "Noah B." },
];

type SeedQuestion = { text: string; options: [string, string, string, string]; correct: 1 | 2 | 3 | 4 };

type SeedQuiz = {
  slug: string;
  title: string;
  category: string;
  description: string;
  timeLimitSeconds: number;
  // Approved pass mark for every initial quiz: 60%, configurable per quiz.
  passPercentage: number;
  questions: SeedQuestion[];
};

// Positions are 1-based (1..4) for both questions and options.
const quizzes: SeedQuiz[] = [
  {
    slug: "web-development-fundamentals",
    title: "Web Development Fundamentals",
    category: "Technical",
    description:
      "Test your core understanding of HTML5 semantics, CSS layout systems, and modern JavaScript.",
    timeLimitSeconds: 900,
    passPercentage: 60,
    questions: [
      {
        text: "Which HTML element represents the dominant content of the body of a page?",
        options: ["<aside>", "<section>", "<main>", "<article>"],
        correct: 3,
      },
      {
        text: "Which HTML5 element is intended for a block of major navigation links?",
        options: ["<menu>", "<header>", "<aside>", "<nav>"],
        correct: 4,
      },
      {
        text: "In CSS, what does `box-sizing: border-box` do?",
        options: [
          "Excludes padding and border from the element's declared width and height",
          "Includes padding and border within the element's declared width and height",
          "Adds a visible border around the element",
          "Resets the element's margins to zero",
        ],
        correct: 2,
      },
      {
        text: "What does `typeof null` return in JavaScript?",
        options: ["\"object\"", "\"null\"", "\"undefined\"", "\"boolean\""],
        correct: 1,
      },
      {
        text: "Which CSS layout module is designed to lay out items in one dimension, as a row or as a column?",
        options: ["CSS Grid", "CSS Floats", "Flexbox", "CSS Counters"],
        correct: 3,
      },
      {
        text: "Which array method returns a new array containing the result of calling a function on every element?",
        options: ["forEach", "map", "filter", "reduce"],
        correct: 2,
      },
      {
        text: "Which attribute gives an image a text alternative that screen readers can announce?",
        options: ["title", "src", "name", "alt"],
        correct: 4,
      },
      {
        text: "Which keyword declares a block-scoped variable that cannot be reassigned?",
        options: ["const", "let", "var", "static"],
        correct: 1,
      },
      {
        text: "Which declaration turns an element into a block-level CSS grid container?",
        options: [
          "display: grid-block;",
          "display: flex-grid;",
          "display: grid;",
          "display: table-grid;",
        ],
        correct: 3,
      },
      {
        text: "In JavaScript, what does the strict equality operator (`===`) compare?",
        options: [
          "Value only, converting types if needed",
          "Both value and type, without type conversion",
          "Only whether both operands are objects",
          "Only whether both operands are numbers",
        ],
        correct: 2,
      },
    ],
  },
  {
    slug: "general-knowledge-challenge",
    title: "General Knowledge Challenge",
    category: "Multidisciplinary",
    description:
      "A timed cross-disciplinary assessment covering science, world history, logic, and current affairs.",
    timeLimitSeconds: 720,
    passPercentage: 60,
    questions: [
      {
        text: "What is the chemical symbol for gold?",
        options: ["Ag", "Au", "Fe", "Gd"],
        correct: 2,
      },
      {
        text: "In which year did the Berlin Wall fall?",
        options: ["1985", "1987", "1991", "1989"],
        correct: 4,
      },
      {
        text: "Which planet is the largest in the Solar System?",
        options: ["Jupiter", "Saturn", "Neptune", "Uranus"],
        correct: 1,
      },
      {
        text: "Which cell organelle is known as the powerhouse of the cell?",
        options: ["Nucleus", "Ribosome", "Mitochondrion", "Golgi apparatus"],
        correct: 3,
      },
      {
        text: "Which ancient civilisation built Machu Picchu?",
        options: ["The Aztec", "The Inca", "The Maya", "The Olmec"],
        correct: 2,
      },
      {
        text: "A snail is at the bottom of a 10-metre well. Each day it climbs 3 metres and each night it slips back 2 metres. On the day it reaches the top it does not slip back. How many days does it take to reach the top?",
        options: ["7 days", "10 days", "8 days", "9 days"],
        correct: 3,
      },
      {
        text: "How many bones are there in an adult human body?",
        options: ["206", "186", "226", "246"],
        correct: 1,
      },
      {
        text: "What is the capital city of Australia?",
        options: ["Sydney", "Melbourne", "Perth", "Canberra"],
        correct: 4,
      },
      {
        text: "What is the value of 2 + 3 × 4?",
        options: ["20", "14", "24", "9"],
        correct: 2,
      },
      {
        text: "Which gas makes up the largest share of Earth's atmosphere?",
        options: ["Oxygen", "Carbon dioxide", "Nitrogen", "Argon"],
        correct: 3,
      },
    ],
  },
];

async function seedUsers(): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;

  // One bcrypt hash, reused by all demo accounts.
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  for (const person of demoUsers) {
    const existing = await prisma.user.findUnique({
      where: { email: person.email },
      select: { id: true },
    });

    if (existing) {
      console.log(`  skipped user ${person.email} (already exists)`);
      skipped += 1;
      continue;
    }

    await prisma.user.create({
      data: {
        email: person.email,
        passwordHash,
        fullName: person.fullName,
        displayName: person.displayName,
      },
    });
    created += 1;
  }

  return { created, skipped };
}

async function seedQuiz(quiz: SeedQuiz, closesAt: Date): Promise<"created" | "skipped"> {
  const existing = await prisma.quiz.findUnique({
    where: { slug: quiz.slug },
    select: { id: true },
  });

  if (existing) {
    console.log(`  skipped quiz "${quiz.title}" (slug ${quiz.slug} already exists)`);
    return "skipped";
  }

  // One nested create: an interrupted seed never leaves a partial quiz.
  await prisma.quiz.create({
    data: {
      slug: quiz.slug,
      title: quiz.title,
      description: quiz.description,
      category: quiz.category,
      timeLimitSeconds: quiz.timeLimitSeconds,
      passPercentage: quiz.passPercentage,
      closesAt,
      questions: {
        create: quiz.questions.map((question, index) => ({
          position: index + 1,
          text: question.text,
          options: {
            create: question.options.map((optionText, optionIndex) => ({
              position: optionIndex + 1,
              text: optionText,
              isCorrect: optionIndex + 1 === question.correct,
            })),
          },
        })),
      },
    },
  });

  console.log(`  created quiz "${quiz.title}" with ${quiz.questions.length} questions`);
  return "created";
}

async function main() {
  const seedStartedAt = new Date();
  const closesAt = new Date(seedStartedAt.getTime() + CLOSES_IN_DAYS * 24 * 60 * 60 * 1000);

  console.log("Seeding users:");
  const users = await seedUsers();
  console.log(
    `Users: ${users.created} created, ${users.skipped} skipped (${demoUsers.length} demo accounts total, ${DEMO_EMAIL_DOMAIN}).`,
  );

  console.log("Seeding quizzes:");
  let createdQuizzes = 0;
  for (const quiz of quizzes) {
    if ((await seedQuiz(quiz, closesAt)) === "created") {
      createdQuizzes += 1;
    }
  }

  console.log(
    `Quizzes: ${createdQuizzes} created, ${quizzes.length - createdQuizzes} skipped. Closing at ${closesAt.toISOString()} (seed time + ${CLOSES_IN_DAYS} days).`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
