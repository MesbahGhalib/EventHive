import bcrypt from "bcrypt";
import { createHash } from "node:crypto";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import { AppError } from "../../middleware/error.middleware";
import { AuthRepository, StoredUser } from "./auth.repository";

export type PublicUser = {
  id: number;
  name: string;
  email: string;
  role: "attendee" | "organizer";
  created_at?: Date;
  updated_at?: Date;
};

export class AuthService {
  constructor(private repository: AuthRepository) {}

  async signup(
    name: string,
    email: string,
    password: string,
    role: "attendee" | "organizer"
  ): Promise<PublicUser> {
    const existing = await this.repository.findByEmail(email);
    if (existing) {
      throw new AppError(409, "Email already registered");
    }

    const digest = createHash("sha256").update(password, "utf8").digest("base64");
    const hashedPassword = `sha256:${await bcrypt.hash(digest, 10)}`;
    let user: StoredUser;
    try {
      user = await this.repository.create(name, email, hashedPassword, role);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        throw new AppError(409, "Email already registered");
      }
      throw error;
    }
    return this.publicSignupUser(user);
  }

  async login(email: string, password: string): Promise<{
    token: string;
    user: PublicUser;
  }> {
    const user = await this.repository.findByEmail(email);
    if (!user || !(await this.passwordMatches(password, user.password))) {
      throw new AppError(401, "Invalid email or password");
    }

    const options: SignOptions = {
      expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"],
    };
    const token = jwt.sign(
      { id: user.id, role: user.role },
      env.jwtSecret,
      options
    );

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  private async passwordMatches(password: string, stored: string): Promise<boolean> {
    if (stored.startsWith("sha256:")) {
      const digest = createHash("sha256").update(password, "utf8").digest("base64");
      return bcrypt.compare(digest, stored.slice("sha256:".length));
    }

    if (Buffer.byteLength(password, "utf8") >= 72) return false;
    return bcrypt.compare(password, stored);
  }

  private publicSignupUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  }
}
