import jwt from "jsonwebtoken";

export function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).json({ message: "Authentication required" });
    }

    if (!process.env.JWT_SECRET) {
        return res.status(503).json({ message: "JWT_SECRET is not configured" });
    }

    try {
        req.user = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({ message: "Invalid or expired authentication token" });
    }
}

export function authorize(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ message: "You do not have permission for this action" });
        }
        next();
    };
}
